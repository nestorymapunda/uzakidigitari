-- Paid credit is sales money for the branch that received the payment.
create or replace function public.fn_branch_cash_sales(p_branch_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select sum(ri.line_total)
    from public.receipt_items ri
    join public.receipts r on r.id = ri.receipt_id
    where r.branch_id = p_branch_id
      and r.status = 'COMPLETED'
      and public.is_business_member(r.business_id)
  ), 0)
  - coalesce((
    select sum(
      case
        when r.payment_method = 'DENI' then coalesce(nullif(r.deni_amount, 0), r.total)
        else coalesce(r.deni_amount, 0)
      end
    )
    from public.receipts r
    where r.branch_id = p_branch_id
      and r.status = 'COMPLETED'
      and public.is_business_member(r.business_id)
  ), 0)
  + coalesce((
    select sum(w.amount)
    from public.wallet_entries w
    where w.branch_id = p_branch_id
      and w.kind = 'DEBT_PAYMENT'
      and public.is_business_member(w.business_id)
  ), 0);
$$;

create or replace function public.fn_wallet_balance(p_branch_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case when exists (
    select 1 from public.branches b
    where b.id = p_branch_id and public.is_business_member(b.business_id)
  ) then
    public.fn_branch_cash_sales(p_branch_id)
    + coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind in ('DEPOSIT', 'FROM_SAVINGS')), 0)
    - coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind = 'ORDER'), 0)
  else 0 end;
$$;

alter table public.customers add column if not exists branch_id uuid references public.branches(id);
alter table public.suppliers add column if not exists branch_id uuid references public.branches(id);

update public.customers c
set branch_id = latest.branch_id
from (
  select distinct on (r.customer_id) r.customer_id, r.branch_id
  from public.receipts r
  where r.customer_id is not null
  order by r.customer_id, r.created_at desc
) latest
where latest.customer_id = c.id
  and c.branch_id is null;

create index if not exists idx_customers_branch on public.customers (branch_id);
create index if not exists idx_suppliers_branch on public.suppliers (branch_id);

create or replace function public.fn_pay_customer_debt(
  p_customer_id uuid,
  p_branch_id uuid,
  p_amount numeric,
  p_description text
) returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customers%rowtype;
  v_branch public.branches%rowtype;
  v_amount numeric;
begin
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'Mteja hapatikani';
  end if;
  if not public.fn_can_use_wallet(v_customer.business_id) then
    raise exception 'Huna ruhusa ya kupokea malipo ya deni';
  end if;
  if v_customer.branch_id is distinct from p_branch_id then
    raise exception 'Mteja huyu si wa tawi hili';
  end if;

  select * into v_branch from public.branches where id = p_branch_id and business_id = v_customer.business_id;
  if not found then
    raise exception 'Tawi halipo';
  end if;

  v_amount := round(p_amount, 2);
  if v_amount is null or v_amount <= 0 then
    raise exception 'Weka kiasi sahihi';
  end if;
  if v_amount > v_customer.outstanding_debt then
    raise exception 'Kiasi kinazidi deni la mteja';
  end if;

  update public.customers
  set outstanding_debt = outstanding_debt - v_amount
  where id = p_customer_id;

  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (
    v_customer.business_id,
    p_branch_id,
    'DEBT_PAYMENT',
    v_amount,
    coalesce(nullif(btrim(p_description), ''), 'Malipo ya deni: ' || v_customer.name),
    auth.uid()
  );

  return v_customer.outstanding_debt - v_amount;
end;
$$;

create or replace function public.fn_apply_sale(
  p_business_id uuid,
  p_branch_id uuid,
  p_customer_id uuid,
  p_items jsonb,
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
  v_seller_name text;
begin
  select coalesce(nullif(btrim(full_name), ''), 'Muuzaji')
    into v_seller_name
  from public.profiles
  where id = auth.uid();
  if v_seller_name is null then
    v_seller_name := 'Muuzaji';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers
    where id = p_customer_id
      and business_id = p_business_id
      and branch_id = p_branch_id
  ) then
    raise exception 'Mteja huyu si wa tawi hili';
  end if;

  v_receipt_number := public.next_receipt_number(p_business_id);
  v_verify_token := replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_');

  insert into public.receipts (
    business_id, branch_id, receipt_number, verify_token,
    served_by, seller_name, customer_id,
    subtotal, discount, total,
    payment_method, cash_amount, mpesa_amount, deni_amount, mpesa_reference,
    status
  ) values (
    p_business_id, p_branch_id, v_receipt_number, v_verify_token,
    auth.uid(), v_seller_name, p_customer_id,
    p_subtotal, p_discount, p_total,
    p_payment_method, p_cash_amount, p_mpesa_amount, p_deni_amount, p_mpesa_reference,
    'COMPLETED'
  ) returning id into v_receipt_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    insert into public.receipt_items (receipt_id, product_id, product_name, quantity, unit_price, line_total)
    values (
      v_receipt_id,
      v_product_id,
      v_item->>'product_name',
      v_qty,
      (v_item->>'unit_price')::numeric,
      (v_item->>'line_total')::numeric
    );

    select quantity_on_hand into v_inventory_qty
    from public.inventory
    where branch_id = p_branch_id and product_id = v_product_id
    for update;

    if v_inventory_qty is null or v_inventory_qty < v_qty then
      raise exception 'Stock haitoshi kwa bidhaa hii';
    end if;

    update public.inventory
    set quantity_on_hand = quantity_on_hand - v_qty,
        updated_at = now()
    where branch_id = p_branch_id and product_id = v_product_id;
  end loop;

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

  if p_mpesa_amount > 0 then
    insert into public.mpesa_transactions (
      business_id, branch_id, direction, amount,
      customer_phone, reference, handled_by
    ) values (
      p_business_id, p_branch_id, 'DEPOSIT', p_mpesa_amount,
      p_customer_phone, p_mpesa_reference, auth.uid()
    );
  end if;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    p_business_id, auth.uid(), 'SALE_CREATED', 'receipts', v_receipt_id::text,
    jsonb_build_object(
      'receipt_number', v_receipt_number,
      'total', p_total,
      'payment_method', p_payment_method,
      'actor_name', v_seller_name,
      'seller_name', v_seller_name,
      'summary', v_seller_name || ' ameuza risiti ' || v_receipt_number
    )
  );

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
    'seller_name', v_seller_name,
    'success', true
  );
exception when others then
  raise exception 'Hitilafu katika mauzo: %', sqlerrm;
end;
$$;

create or replace function public.fn_advance_transfer_status(
  p_transfer_id uuid,
  p_new_status text,
  p_variance_reason text default null,
  p_received_items jsonb default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_transfer record;
  v_item record;
  v_ri jsonb;
  v_transfer_item record;
  v_have numeric;
  v_name text;
  v_actor text;
  v_from text;
  v_to text;
  v_items text;
  v_summary text;
  v_received numeric;
  v_source public.products%rowtype;
  v_dest_product uuid;
  v_item_name text;
  v_unit text;
  v_cost numeric;
  v_sale numeric;
  v_reorder numeric;
  v_category text;
begin
  select * into v_transfer from public.stock_transfers
  where id = p_transfer_id for update;

  if not found then
    raise exception 'Uhamisho haupatikani';
  end if;

  if not public.is_business_member(v_transfer.business_id) then
    raise exception 'Huna ruhusa ya uhamisho huu';
  end if;

  if not (
    (v_transfer.status = 'PENDING' and p_new_status in ('APPROVED','REJECTED')) or
    (v_transfer.status = 'APPROVED' and p_new_status = 'IN_TRANSIT') or
    (v_transfer.status = 'IN_TRANSIT' and p_new_status = 'RECEIVED')
  ) then
    raise exception 'Mabadiliko ya hali si sahihi: % → %', v_transfer.status, p_new_status;
  end if;

  if p_new_status = 'RECEIVED' and not exists (
    select 1 from public.business_members bm
    where bm.business_id = v_transfer.business_id
      and bm.user_id = auth.uid()
      and bm.is_active = true
      and (
        bm.branch_id = v_transfer.to_branch_id
        or (bm.branch_id is null and bm.role in ('OWNER_ADMIN', 'MANAGER'))
      )
  ) then
    raise exception 'Hatua ya mwisho inafanywa na mpokeaji wa tawi lengwa tu';
  end if;

  if p_new_status = 'IN_TRANSIT' then
    for v_item in
      select * from public.stock_transfer_items where transfer_id = p_transfer_id
    loop
      if v_item.quantity_sent is null or v_item.quantity_sent <= 0 then
        raise exception 'Kiasi cha uhamisho lazima kiwe zaidi ya sifuri';
      end if;

      select p.name, coalesce(i.quantity_on_hand, 0)
        into v_name, v_have
      from public.products p
      left join public.inventory i
        on i.product_id = p.id and i.branch_id = v_transfer.from_branch_id
      where p.id = v_item.product_id;

      if v_have < v_item.quantity_sent then
        raise exception 'Uhamisho umekataliwa: % inayotakiwa ni %, iliyopo ni %',
          coalesce(v_name, 'bidhaa'), v_item.quantity_sent, v_have;
      end if;

      update public.inventory
      set quantity_on_hand = quantity_on_hand - v_item.quantity_sent,
          updated_at = now()
      where branch_id = v_transfer.from_branch_id
        and product_id = v_item.product_id
        and quantity_on_hand >= v_item.quantity_sent;

      if not found then
        raise exception 'Uhamisho umekataliwa: stock ya % haitoshi', coalesce(v_name, 'bidhaa');
      end if;
    end loop;

    update public.stock_transfers
    set status = 'IN_TRANSIT', updated_at = now(), approved_by = coalesce(approved_by, auth.uid())
    where id = p_transfer_id;
  end if;

  if p_new_status = 'RECEIVED' then
    if p_received_items is null then
      raise exception 'Kiasi kilichopokelewa kinahitajika';
    end if;

    for v_ri in select * from jsonb_array_elements(p_received_items)
    loop
      v_received := (v_ri->>'quantity_received')::numeric;
      if v_received is null or v_received < 0 then
        raise exception 'Kiasi kilichopokelewa hakiwezi kuwa hasi';
      end if;

      select * into v_transfer_item from public.stock_transfer_items
      where id = (v_ri->>'transfer_item_id')::uuid;

      update public.stock_transfer_items
      set quantity_received = v_received
      where id = (v_ri->>'transfer_item_id')::uuid;

      v_unit := 'kipande';
      v_cost := 0;
      v_sale := 0;
      v_reorder := 0;
      v_category := null;
      v_item_name := nullif(btrim(coalesce(v_transfer_item.product_name, '')), '');
      if v_transfer_item.product_id is not null then
        select * into v_source from public.products where id = v_transfer_item.product_id;
        if found then
          v_item_name := v_source.name;
          v_unit := coalesce(v_source.unit, 'kipande');
          v_cost := coalesce(v_source.cost_price, 0);
          v_sale := coalesce(v_source.sale_price, 0);
          v_reorder := coalesce(v_source.reorder_level, 0);
          v_category := v_source.category;
        end if;
      end if;
      if v_item_name is null then
        raise exception 'Jina la bidhaa ya uhamisho halipo';
      end if;

      v_dest_product := null;
      select i.product_id into v_dest_product
      from public.inventory i
      join public.products p on p.id = i.product_id
      where i.branch_id = v_transfer.to_branch_id
        and lower(btrim(p.name)) = lower(btrim(v_item_name))
      limit 1;

      if v_dest_product is null then
        insert into public.products (
          business_id, name, sku, unit, cost_price, sale_price, reorder_level, category, is_active
        ) values (
          v_transfer.business_id,
          v_item_name,
          null,
          v_unit,
          v_cost,
          v_sale,
          v_reorder,
          v_category,
          true
        ) returning id into v_dest_product;
      end if;

      insert into public.inventory (business_id, branch_id, product_id, quantity_on_hand)
      values (
        v_transfer.business_id, v_transfer.to_branch_id,
        v_dest_product,
        v_received
      )
      on conflict (branch_id, product_id)
      do update set
        quantity_on_hand = inventory.quantity_on_hand + v_received,
        updated_at = now();
    end loop;

    update public.stock_transfers
    set status = 'RECEIVED',
        variance_reason = p_variance_reason,
        received_by = auth.uid(),
        updated_at = now()
    where id = p_transfer_id;

    insert into public.notifications (business_id, branch_id, type, message)
    values (
      v_transfer.business_id, v_transfer.to_branch_id, 'TRANSFER_RECEIVED',
      'Uhamisho wa bidhaa umefika tawi lako'
    );
  end if;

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

  if p_new_status = 'REJECTED' then
    update public.stock_transfers
    set status = 'REJECTED', approved_by = auth.uid(), updated_at = now()
    where id = p_transfer_id;
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Mtumiaji') into v_actor
  from public.profiles where id = auth.uid();

  select name into v_from from public.branches where id = v_transfer.from_branch_id;
  select name into v_to from public.branches where id = v_transfer.to_branch_id;

  select string_agg(coalesce(ti.product_name, p.name) || ' x ' || ti.quantity_sent::text, ', ')
    into v_items
  from public.stock_transfer_items ti
  left join public.products p on p.id = ti.product_id
  where ti.transfer_id = p_transfer_id;

  v_summary := coalesce(v_actor, 'Mtumiaji') || ' — ' ||
    case p_new_status
      when 'APPROVED' then 'ameidhinisha uhamisho'
      when 'IN_TRANSIT' then 'ametuma bidhaa'
      when 'RECEIVED' then 'amethibitisha upokeaji'
      when 'REJECTED' then 'amekataa uhamisho'
      else 'amebadilisha uhamisho'
    end ||
    ' (' || coalesce(v_from, '') || ' → ' || coalesce(v_to, '') || ')' ||
    case when v_items is not null then ': ' || v_items else '' end;

  insert into public.audit_logs (
    business_id, user_id, action, table_name, record_id, old_data, new_data
  ) values (
    v_transfer.business_id, auth.uid(),
    'TRANSFER_STATUS_CHANGED', 'stock_transfers', p_transfer_id::text,
    jsonb_build_object('status', v_transfer.status),
    jsonb_build_object(
      'status', p_new_status,
      'actor_name', coalesce(v_actor, 'Mtumiaji'),
      'from_branch', v_from,
      'to_branch', v_to,
      'items', v_items,
      'summary', v_summary
    )
  );

  return jsonb_build_object('success', true, 'new_status', p_new_status);
exception when others then
  raise exception 'Hitilafu ya uhamisho: %', sqlerrm;
end;
$$;
