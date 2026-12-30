-- Loans taken from the main wallet reduce sales cash and wallet balance until repaid.
-- Loans taken from the drinks wallet reduce that wallet until repaid.

create table if not exists public.wallet_loans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  amount numeric(14,2) not null check (amount > 0),
  description text not null,
  loan_date date not null default current_date,
  is_paid boolean not null default false,
  paid_on date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.drink_loans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  amount numeric(14,2) not null check (amount > 0),
  description text not null,
  loan_date date not null default current_date,
  is_paid boolean not null default false,
  paid_on date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists wallet_loans_branch_date_idx
  on public.wallet_loans (branch_id, loan_date desc, created_at desc);
create index if not exists drink_loans_branch_date_idx
  on public.drink_loans (branch_id, loan_date desc, created_at desc);

alter table public.wallet_loans enable row level security;
alter table public.drink_loans enable row level security;

drop policy if exists "Members read wallet loans" on public.wallet_loans;
create policy "Members read wallet loans" on public.wallet_loans
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read drink loans" on public.drink_loans;
create policy "Members read drink loans" on public.drink_loans
  for select to authenticated using (public.is_business_member(business_id));

grant select on public.wallet_loans to authenticated;
grant select on public.drink_loans to authenticated;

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
  ), 0)
  - coalesce((
    select sum(e.amount)
    from public.expenses e
    join public.branches b on b.id = e.branch_id
    where e.branch_id = p_branch_id
      and public.is_business_member(b.business_id)
  ), 0)
  - coalesce((
    select sum(l.amount)
    from public.wallet_loans l
    join public.branches b on b.id = l.branch_id
    where l.branch_id = p_branch_id
      and l.is_paid = false
      and public.is_business_member(b.business_id)
  ), 0);
$$;

create or replace function public.fn_drink_wallet_balance(p_branch_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.fn_drink_branch_ok(p_branch_id);
  return coalesce((
    select sum(case when kind in ('DEPOSIT', 'SALE', 'LOAN_IN') then amount else -amount end)
    from public.drink_wallet_entries
    where branch_id = p_branch_id
  ), 0)
  - coalesce((
    select sum(amount)
    from public.drink_loans
    where branch_id = p_branch_id
      and is_paid = false
  ), 0);
end;
$$;

create or replace function public.fn_wallet_borrow(
  p_branch_id uuid,
  p_amount numeric,
  p_description text,
  p_loan_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_note text;
  v_wallet numeric;
  v_cash numeric;
  v_room numeric;
begin
  select business_id into v_business
  from public.branches
  where id = p_branch_id and is_active = true;

  if v_business is null or not public.is_business_member(v_business) then
    raise exception 'Tawi hili halipo kwenye biashara yako';
  end if;

  perform 1 from public.branches where id = p_branch_id for update;

  v_note := btrim(coalesce(p_description, ''));
  if v_note = '' then
    raise exception 'Andika maelezo';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha kukopa';
  end if;

  v_wallet := public.fn_wallet_balance(p_branch_id);
  v_cash := public.fn_branch_cash_sales(p_branch_id);
  v_room := least(greatest(v_wallet, 0), greatest(v_cash, 0));
  if p_amount > v_room then
    raise exception 'Kiasi kinazidi salio linalopatikana. Unaweza kukopa hadi %', round(v_room);
  end if;

  insert into public.wallet_loans (business_id, branch_id, amount, description, loan_date, created_by)
  values (v_business, p_branch_id, p_amount, v_note, coalesce(p_loan_date, current_date), auth.uid());

  return jsonb_build_object('success', true, 'amount', p_amount);
end;
$$;

create or replace function public.fn_wallet_pay_loan(p_loan_id uuid, p_paid_on date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.wallet_loans%rowtype;
begin
  select * into v_loan from public.wallet_loans where id = p_loan_id for update;
  if v_loan.id is null or not public.is_business_member(v_loan.business_id) then
    raise exception 'Deni hili halipo';
  end if;
  if v_loan.is_paid then
    raise exception 'Deni hili tayari limelipwa';
  end if;

  update public.wallet_loans
    set is_paid = true,
        paid_on = coalesce(p_paid_on, current_date)
  where id = p_loan_id;

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_drink_lend(
  p_branch_id uuid,
  p_amount numeric,
  p_description text,
  p_loan_date date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_note text;
  v_wallet numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  perform 1 from public.branches where id = p_branch_id for update;

  v_note := btrim(coalesce(p_description, ''));
  if v_note = '' then
    raise exception 'Andika maelezo';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha kukopa';
  end if;

  v_wallet := public.fn_drink_wallet_balance(p_branch_id);
  if p_amount > v_wallet then
    raise exception 'Wallet ya vinywaji haitoshi. Salio: %', round(greatest(v_wallet, 0));
  end if;

  insert into public.drink_loans (business_id, branch_id, amount, description, loan_date, created_by)
  values (v_business, p_branch_id, p_amount, v_note, coalesce(p_loan_date, current_date), auth.uid());

  return jsonb_build_object('success', true, 'amount', p_amount);
end;
$$;

create or replace function public.fn_drink_pay_loan(p_loan_id uuid, p_paid_on date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.drink_loans%rowtype;
begin
  select * into v_loan from public.drink_loans where id = p_loan_id for update;
  if v_loan.id is null then
    raise exception 'Deni hili halipo';
  end if;
  perform public.fn_drink_branch_ok(v_loan.branch_id);
  if v_loan.is_paid then
    raise exception 'Deni hili tayari limelipwa';
  end if;

  update public.drink_loans
    set is_paid = true,
        paid_on = coalesce(p_paid_on, current_date)
  where id = p_loan_id;

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.fn_branch_cash_sales(uuid) from public;
revoke all on function public.fn_drink_wallet_balance(uuid) from public;
revoke all on function public.fn_wallet_borrow(uuid, numeric, text, date) from public;
revoke all on function public.fn_wallet_pay_loan(uuid, date) from public;
revoke all on function public.fn_drink_lend(uuid, numeric, text, date) from public;
revoke all on function public.fn_drink_pay_loan(uuid, date) from public;

grant execute on function public.fn_branch_cash_sales(uuid) to authenticated;
grant execute on function public.fn_drink_wallet_balance(uuid) to authenticated;
grant execute on function public.fn_wallet_borrow(uuid, numeric, text, date) to authenticated;
grant execute on function public.fn_wallet_pay_loan(uuid, date) to authenticated;
grant execute on function public.fn_drink_lend(uuid, numeric, text, date) to authenticated;
grant execute on function public.fn_drink_pay_loan(uuid, date) to authenticated;
