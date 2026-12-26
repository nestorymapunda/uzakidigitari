-- Credit sales stay out of the wallet until the customer pays.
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
  ), 0);
$$;

alter table public.wallet_entries drop constraint if exists wallet_entries_kind_check;
alter table public.wallet_entries
  add constraint wallet_entries_kind_check
  check (kind in ('DEPOSIT', 'ORDER', 'FROM_SAVINGS', 'DEBT_PAYMENT'));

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
    + coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind in ('DEPOSIT', 'FROM_SAVINGS', 'DEBT_PAYMENT')), 0)
    - coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind = 'ORDER'), 0)
  else 0 end;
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
begin
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'Mteja hapatikani';
  end if;
  if not public.fn_can_use_wallet(v_customer.business_id) then
    raise exception 'Huna ruhusa ya kupokea malipo ya deni';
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

revoke all on function public.fn_pay_customer_debt(uuid, uuid, numeric, text) from public;
grant execute on function public.fn_pay_customer_debt(uuid, uuid, numeric, text) to authenticated;
