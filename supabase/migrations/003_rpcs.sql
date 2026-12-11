-- ============================================================
-- UZA KIDIGITALI — Migration 003: Business Logic RPCs & Triggers
-- ============================================================

-- ============================================================
-- SEQUENCE NUMBER HELPER
-- ============================================================
create or replace function public.next_receipt_number(p_business_id uuid)
returns text language plpgsql security definer as $$
declare
  v_count integer;
  v_year text := to_char(now(), 'YYYY');
begin
  select count(*) + 1 into v_count
  from public.receipts
  where business_id = p_business_id
    and extract(year from created_at) = extract(year from now());
  return 'RCT-' || v_year || '-' || lpad(v_count::text, 5, '0');
end;
$$;

-- ============================================================
-- fn_apply_sale — Atomic POS checkout
-- ============================================================
create or replace function public.fn_apply_sale(
  p_business_id uuid,
  p_branch_id uuid,
  p_customer_id uuid,
  p_items jsonb,         -- [{product_id, product_name, quantity, unit_price, line_total}]
  p_subtotal numeric,
  p_discount numeric,
  p_total numeric,
  p_payment_method text,
  p_cash_amount numeric default 0,
  p_mpesa_amount numeric default 0,
  p_deni_amount numeric default 0,
  p_mpesa_reference text default null,
  p_customer_phone text default null
)
returns jsonb language plpgsql security definer as $$
declare
  v_receipt_id uuid;
  v_receipt_number text;
  v_verify_token text;
  v_item jsonb;
  v_product_id uuid;
  v_qty numeric;
  v_inventory_qty numeric;
begin
  -- Generate receipt number and verify token
  v_receipt_number := public.next_receipt_number(p_business_id);
  -- URL-safe base64 (RFC 4648 §5) — PostgreSQL encode() does not support 'base64url'
  v_verify_token := replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_');

  -- Insert receipt
  insert into public.receipts (
    business_id, branch_id, receipt_number, verify_token,
    served_by, customer_id,
    subtotal, discount, total,
    payment_method, cash_amount, mpesa_amount, deni_amount, mpesa_reference,
    status
  ) values (
    p_business_id, p_branch_id, v_receipt_number, v_verify_token,
    auth.uid(), p_customer_id,
    p_subtotal, p_discount, p_total,
    p_payment_method, p_cash_amount, p_mpesa_amount, p_deni_amount, p_mpesa_reference,
    'COMPLETED'
  ) returning id into v_receipt_id;

  -- Process each item
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    -- Insert receipt item
    insert into public.receipt_items (receipt_id, product_id, product_name, quantity, unit_price, line_total)
    values (
      v_receipt_id,
      v_product_id,
      v_item->>'product_name',
      v_qty,
      (v_item->>'unit_price')::numeric,
      (v_item->>'line_total')::numeric
    );

    -- Decrement inventory (ensure stock exists)
    select quantity_on_hand into v_inventory_qty
    from public.inventory
    where branch_id = p_branch_id and product_id = v_product_id
    for update;

    if v_inventory_qty is null then
      -- Create inventory record if it doesn't exist (new stock scenario)
      insert into public.inventory (business_id, branch_id, product_id, quantity_on_hand)
      values (p_business_id, p_branch_id, v_product_id, -v_qty)
      on conflict (branch_id, product_id)
      do update set quantity_on_hand = inventory.quantity_on_hand - v_qty,
                    updated_at = now();
    else
      update public.inventory
      set quantity_on_hand = quantity_on_hand - v_qty,
          updated_at = now()
      where branch_id = p_branch_id and product_id = v_product_id;
    end if;
  end loop;

  -- Update customer debt if DENI payment
  if p_customer_id is not null and p_deni_amount > 0 then
    update public.customers
    set outstanding_debt = outstanding_debt + p_deni_amount,
        last_purchase_at = now()
    where id = p_customer_id;
  elsif p_customer_id is not null then
    update public.customers
    set last_purchase_at = now()
    where id = p_customer_id;
  end if;

  -- Record M-Pesa transaction if applicable
  if p_mpesa_amount > 0 then
    insert into public.mpesa_transactions (
      business_id, branch_id, direction, amount,
      customer_phone, reference, handled_by
    ) values (
      p_business_id, p_branch_id, 'DEPOSIT', p_mpesa_amount,
      p_customer_phone, p_mpesa_reference, auth.uid()
    );
  end if;

  -- Write audit log
  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    p_business_id, auth.uid(), 'SALE_CREATED', 'receipts', v_receipt_id::text,
    jsonb_build_object('receipt_number', v_receipt_number, 'total', p_total, 'payment_method', p_payment_method)
  );

  -- Check for large sale notification (> 500,000 TZS)
  if p_total >= 500000 then
    insert into public.notifications (business_id, branch_id, type, message)
    values (
      p_business_id, p_branch_id, 'LARGE_SALE',
      'Mauzo makubwa yamerekodi: TZS ' || to_char(p_total, 'FM999,999,999') || ' — Risiti ' || v_receipt_number
    );
  end if;

  return jsonb_build_object(
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number,
    'verify_token', v_verify_token,
    'success', true
  );
exception when others then
  raise exception 'Hitilafu katika mauzo: %', sqlerrm;
end;
$$;

-- ============================================================
-- fn_advance_transfer_status — Stock transfer state machine
-- ============================================================
create or replace function public.fn_advance_transfer_status(
  p_transfer_id uuid,
  p_new_status text,
  p_variance_reason text default null,
  p_received_items jsonb default null  -- [{transfer_item_id, quantity_received}]
)
returns jsonb language plpgsql security definer as $$
declare
  v_transfer record;
  v_item record;
  v_ri jsonb;
  v_transfer_item record;
begin
  -- Load transfer with lock
  select * into v_transfer from public.stock_transfers
  where id = p_transfer_id for update;

  if not found then
    raise exception 'Uhamisho haupatikani';
  end if;

  -- Validate state machine transitions
  if not (
    (v_transfer.status = 'PENDING' and p_new_status in ('APPROVED','REJECTED')) or
    (v_transfer.status = 'APPROVED' and p_new_status = 'IN_TRANSIT') or
    (v_transfer.status = 'IN_TRANSIT' and p_new_status = 'RECEIVED')
  ) then
    raise exception 'Mabadiliko ya hali si sahihi: % → %', v_transfer.status, p_new_status;
  end if;

  -- When moving to IN_TRANSIT: deduct from source branch
  if p_new_status = 'IN_TRANSIT' then
    for v_item in
      select * from public.stock_transfer_items where transfer_id = p_transfer_id
    loop
      update public.inventory
      set quantity_on_hand = quantity_on_hand - v_item.quantity_sent,
          updated_at = now()
      where branch_id = v_transfer.from_branch_id and product_id = v_item.product_id;
    end loop;

    update public.stock_transfers
    set status = 'IN_TRANSIT', updated_at = now(), approved_by = auth.uid()
    where id = p_transfer_id;
  end if;

  -- When marking as RECEIVED: add to destination branch
  if p_new_status = 'RECEIVED' then
    -- Require variance reason if items differ
    for v_ri in select * from jsonb_array_elements(p_received_items)
    loop
      select * into v_transfer_item from public.stock_transfer_items
      where id = (v_ri->>'transfer_item_id')::uuid;

      -- Update quantity_received
      update public.stock_transfer_items
      set quantity_received = (v_ri->>'quantity_received')::numeric
      where id = (v_ri->>'transfer_item_id')::uuid;

      -- Add to destination inventory
      insert into public.inventory (business_id, branch_id, product_id, quantity_on_hand)
      values (
        v_transfer.business_id, v_transfer.to_branch_id,
        v_transfer_item.product_id,
        (v_ri->>'quantity_received')::numeric
      )
      on conflict (branch_id, product_id)
      do update set
        quantity_on_hand = inventory.quantity_on_hand + (v_ri->>'quantity_received')::numeric,
        updated_at = now();
    end loop;

    update public.stock_transfers
    set status = 'RECEIVED',
        variance_reason = p_variance_reason,
        received_by = auth.uid(),
        updated_at = now()
    where id = p_transfer_id;

    -- Notification: transfer received
    insert into public.notifications (business_id, branch_id, type, message)
    values (
      v_transfer.business_id, v_transfer.to_branch_id, 'TRANSFER_RECEIVED',
      'Uhamisho wa bidhaa umefika tawi lako'
    );
  end if;

  -- Handle APPROVED state
  if p_new_status = 'APPROVED' then
    update public.stock_transfers
    set status = 'APPROVED', approved_by = auth.uid(), updated_at = now()
    where id = p_transfer_id;

    insert into public.notifications (business_id, branch_id, type, message)
    values (
      v_transfer.business_id, v_transfer.from_branch_id, 'TRANSFER_PENDING',
      'Uhamisho wa bidhaa umeidhinishwa — tayari kutumwa'
    );
  end if;

  -- Handle REJECTED state
  if p_new_status = 'REJECTED' then
    update public.stock_transfers
    set status = 'REJECTED', approved_by = auth.uid(), updated_at = now()
    where id = p_transfer_id;
  end if;

  -- Audit log
  insert into public.audit_logs (
    business_id, user_id, action, table_name, record_id,
    old_data, new_data
  ) values (
    v_transfer.business_id, auth.uid(),
    'TRANSFER_STATUS_CHANGED', 'stock_transfers', p_transfer_id::text,
    jsonb_build_object('status', v_transfer.status),
    jsonb_build_object('status', p_new_status)
  );

  return jsonb_build_object('success', true, 'new_status', p_new_status);
exception when others then
  raise exception 'Hitilafu ya uhamisho: %', sqlerrm;
end;
$$;

-- ============================================================
-- fn_void_receipt — VOID (never delete) a receipt
-- ============================================================
create or replace function public.fn_void_receipt(
  p_receipt_id uuid,
  p_reason text
)
returns jsonb language plpgsql security definer as $$
declare
  v_receipt record;
  v_item record;
begin
  select * into v_receipt from public.receipts
  where id = p_receipt_id for update;

  if not found then
    raise exception 'Risiti haipatikani';
  end if;

  if v_receipt.status = 'VOIDED' then
    raise exception 'Risiti hii tayari imefutwa';
  end if;

  -- Check caller is admin/manager
  if not public.is_admin_or_manager(v_receipt.business_id) then
    raise exception 'Huna ruhusa ya kufuta risiti';
  end if;

  -- Mark voided
  update public.receipts
  set status = 'VOIDED',
      voided_by = auth.uid(),
      voided_reason = p_reason,
      voided_at = now()
  where id = p_receipt_id;

  -- Reverse inventory deductions
  for v_item in
    select * from public.receipt_items where receipt_id = p_receipt_id
  loop
    update public.inventory
    set quantity_on_hand = quantity_on_hand + v_item.quantity,
        updated_at = now()
    where branch_id = v_receipt.branch_id and product_id = v_item.product_id;
  end loop;

  -- Reverse customer debt if it was a DENI sale
  if v_receipt.customer_id is not null and v_receipt.deni_amount > 0 then
    update public.customers
    set outstanding_debt = greatest(0, outstanding_debt - v_receipt.deni_amount)
    where id = v_receipt.customer_id;
  end if;

  -- Audit log
  insert into public.audit_logs (
    business_id, user_id, action, table_name, record_id,
    old_data, new_data
  ) values (
    v_receipt.business_id, auth.uid(),
    'RECEIPT_VOIDED', 'receipts', p_receipt_id::text,
    jsonb_build_object('status', 'COMPLETED'),
    jsonb_build_object('status', 'VOIDED', 'reason', p_reason)
  );

  return jsonb_build_object('success', true);
exception when others then
  raise exception 'Hitilafu ya kufuta risiti: %', sqlerrm;
end;
$$;

-- ============================================================
-- fn_verify_receipt — Public (no auth) receipt verification
-- Returns ONLY safe fields, no PII
-- ============================================================
create or replace function public.fn_verify_receipt(p_token text)
returns jsonb language plpgsql security definer as $$
declare
  v_receipt record;
  v_business record;
  v_branch record;
  v_items jsonb;
begin
  select r.*, b.name as business_name, br.name as branch_name
  into v_receipt
  from public.receipts r
  join public.businesses b on b.id = r.business_id
  join public.branches br on br.id = r.branch_id
  where r.verify_token = p_token;

  if not found then
    return jsonb_build_object('valid', false, 'message', 'Risiti haipatikani');
  end if;

  -- Get items (no PII)
  select jsonb_agg(jsonb_build_object(
    'product_name', ri.product_name,
    'quantity', ri.quantity,
    'unit_price', ri.unit_price,
    'line_total', ri.line_total
  )) into v_items
  from public.receipt_items ri
  where ri.receipt_id = v_receipt.id;

  return jsonb_build_object(
    'valid', true,
    'status', v_receipt.status,
    'receipt_number', v_receipt.receipt_number,
    'business_name', v_receipt.business_name,
    'branch_name', v_receipt.branch_name,
    'date', v_receipt.created_at,
    'subtotal', v_receipt.subtotal,
    'discount', v_receipt.discount,
    'total', v_receipt.total,
    'payment_method', v_receipt.payment_method,
    'items', coalesce(v_items, '[]'::jsonb),
    'voided_at', v_receipt.voided_at,
    'voided_reason', v_receipt.voided_reason
  );
end;
$$;

-- Grant public access to verify function only
grant execute on function public.fn_verify_receipt(text) to anon, authenticated;
grant execute on function public.fn_apply_sale to authenticated;
grant execute on function public.fn_advance_transfer_status to authenticated;
grant execute on function public.fn_void_receipt to authenticated;

-- ============================================================
-- Trigger: auto-create notifications for low stock
-- ============================================================
create or replace function public.check_low_stock()
returns trigger language plpgsql security definer as $$
declare
  v_product record;
  v_reorder_level numeric;
begin
  -- Get product reorder level
  select p.reorder_level, p.name, p.business_id
  into v_product
  from public.products p
  where p.id = new.product_id;

  if v_product.reorder_level is not null and v_product.reorder_level > 0 then
    if new.quantity_on_hand <= v_product.reorder_level and
       (old is null or old.quantity_on_hand > v_product.reorder_level) then
      -- Create low stock notification
      insert into public.notifications (business_id, branch_id, type, message)
      values (
        new.business_id,
        new.branch_id,
        'LOW_STOCK',
        'Bidhaa "' || v_product.name || '" inakaribia kuisha (baki: ' ||
        new.quantity_on_hand || ')'
      )
      on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_low_stock on public.inventory;
create trigger trg_check_low_stock
  after insert or update of quantity_on_hand on public.inventory
  for each row execute function public.check_low_stock();
