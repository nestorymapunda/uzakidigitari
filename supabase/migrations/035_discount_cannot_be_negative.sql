-- A discount can only reduce a receipt. Negative discount values increased the bill.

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
returns jsonb
language plpgsql
security definer
as $$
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
  if coalesce(p_discount, 0) < 0 then
    raise exception 'Punguzo haliwezi kuwa hasi';
  end if;
  if coalesce(p_discount, 0) > coalesce(p_subtotal, 0) then
    raise exception 'Punguzo haliwezi kuzidi jumla ya bidhaa';
  end if;
  if abs(coalesce(p_total, 0) - (coalesce(p_subtotal, 0) - coalesce(p_discount, 0))) > 0.01 then
    raise exception 'Jumla ya risiti hailingani na punguzo';
  end if;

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
    p_subtotal, coalesce(p_discount, 0), p_total,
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

alter table public.receipts drop constraint if exists receipts_discount_nonnegative;
alter table public.receipts
  add constraint receipts_discount_nonnegative check (discount >= 0);
