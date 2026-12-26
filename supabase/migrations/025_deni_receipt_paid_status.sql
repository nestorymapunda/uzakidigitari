alter table public.receipts
  add column if not exists deni_paid numeric not null default 0;

do $$
declare
  v_customer record;
  v_receipt record;
  v_paid numeric;
  v_due numeric;
  v_apply numeric;
  v_deni numeric;
begin
  for v_customer in
    select id, branch_id, outstanding_debt
    from public.customers
  loop
    select coalesce(sum(
      case
        when payment_method = 'DENI' then coalesce(nullif(deni_amount, 0), total)
        else coalesce(deni_amount, 0)
      end
    ), 0)
    into v_paid
    from public.receipts
    where customer_id = v_customer.id
      and status = 'COMPLETED'
      and (payment_method = 'DENI' or deni_amount > 0);

    v_paid := greatest(v_paid - coalesce(v_customer.outstanding_debt, 0), 0);

    for v_receipt in
      select id, payment_method, deni_amount, total
      from public.receipts
      where customer_id = v_customer.id
        and status = 'COMPLETED'
        and (payment_method = 'DENI' or deni_amount > 0)
      order by created_at, receipt_number
    loop
      v_deni := case
        when v_receipt.payment_method = 'DENI' then coalesce(nullif(v_receipt.deni_amount, 0), v_receipt.total)
        else coalesce(v_receipt.deni_amount, 0)
      end;
      v_apply := least(v_deni, v_paid);
      update public.receipts set deni_paid = v_apply where id = v_receipt.id;
      v_paid := v_paid - v_apply;
    end loop;
  end loop;
end;
$$;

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
  v_left numeric;
  v_receipt record;
  v_deni numeric;
  v_due numeric;
  v_apply numeric;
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

  v_left := v_amount;
  for v_receipt in
    select id, payment_method, deni_amount, total, deni_paid
    from public.receipts
    where customer_id = p_customer_id
      and branch_id = p_branch_id
      and status = 'COMPLETED'
      and (payment_method = 'DENI' or deni_amount > 0)
    order by created_at, receipt_number
    for update
  loop
    v_deni := case
      when v_receipt.payment_method = 'DENI' then coalesce(nullif(v_receipt.deni_amount, 0), v_receipt.total)
      else coalesce(v_receipt.deni_amount, 0)
    end;
    v_due := greatest(v_deni - coalesce(v_receipt.deni_paid, 0), 0);
    if v_due > 0 then
      v_apply := least(v_due, v_left);
      update public.receipts
      set deni_paid = coalesce(deni_paid, 0) + v_apply
      where id = v_receipt.id;
      v_left := v_left - v_apply;
    end if;
    exit when v_left <= 0;
  end loop;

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
