-- Soda profit withdrawals are limited to the remaining monthly drink profit and the soda wallet.

create table if not exists public.drink_profit_withdrawals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  profit_month text not null check (profit_month ~ '^[0-9]{4}-[0-9]{2}$'),
  amount numeric(14,2) not null check (amount > 0),
  description text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists drink_profit_withdrawals_branch_month_idx
  on public.drink_profit_withdrawals (branch_id, profit_month desc, created_at desc);

alter table public.drink_profit_withdrawals enable row level security;

drop policy if exists "Members read drink profit withdrawals" on public.drink_profit_withdrawals;
create policy "Members read drink profit withdrawals" on public.drink_profit_withdrawals
  for select to authenticated using (public.is_business_member(business_id));

grant select on public.drink_profit_withdrawals to authenticated;

alter table public.drink_wallet_entries drop constraint if exists drink_wallet_entries_kind_check;
alter table public.drink_wallet_entries
  add constraint drink_wallet_entries_kind_check
  check (kind in ('DEPOSIT', 'SALE', 'LOAN_IN', 'ORDER', 'LOAN_OUT', 'DAMAGE', 'PROFIT_OUT'));

create or replace function public.fn_drink_month_profit(p_branch_id uuid, p_month text)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sell numeric;
  v_cost numeric;
  v_damage numeric;
  v_withdrawn numeric;
begin
  perform public.fn_drink_branch_ok(p_branch_id);
  if p_month is null or p_month !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Chagua mwezi';
  end if;

  with prices as (
    select
      category,
      lower(product_name) as product_name,
      sum(buy_total) / nullif(sum(pieces), 0) as cost,
      sum(pieces * sell_each) / nullif(sum(pieces), 0) as sell_avg
    from public.drink_stock_entries
    where branch_id = p_branch_id
    group by category, lower(product_name)
  )
  select
    coalesce(sum(round(r.pieces * coalesce(p.sell_avg, 0))), 0),
    coalesce(sum(round(r.pieces * coalesce(p.cost, 0))), 0)
    into v_sell, v_cost
  from public.drink_stock_removals r
  left join prices p
    on p.category = r.category
   and p.product_name = lower(r.product_name)
  where r.branch_id = p_branch_id
    and to_char(r.removed_on, 'YYYY-MM') = p_month;

  with prices as (
    select
      category,
      lower(product_name) as product_name,
      sum(buy_total) / nullif(sum(pieces), 0) as cost
    from public.drink_stock_entries
    where branch_id = p_branch_id
    group by category, lower(product_name)
  )
  select round(coalesce(sum(d.pieces * coalesce(p.cost, 0)), 0))
    into v_damage
  from public.drink_damages d
  left join prices p
    on p.category = d.category
   and p.product_name = lower(d.product_name)
  where d.branch_id = p_branch_id
    and to_char(d.damaged_on, 'YYYY-MM') = p_month;

  select coalesce(sum(amount), 0)
    into v_withdrawn
  from public.drink_profit_withdrawals
  where branch_id = p_branch_id
    and profit_month = p_month;

  return coalesce(v_sell, 0) - coalesce(v_cost, 0) - coalesce(v_damage, 0) - coalesce(v_withdrawn, 0);
end;
$$;

create or replace function public.fn_drink_withdraw_profit(
  p_branch_id uuid,
  p_month text,
  p_amount numeric,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_note text;
  v_profit numeric;
  v_wallet numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  perform 1 from public.branches where id = p_branch_id for update;

  v_note := btrim(coalesce(p_description, ''));
  if v_note = '' then
    raise exception 'Andika maelezo';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha faida';
  end if;

  v_profit := public.fn_drink_month_profit(p_branch_id, p_month);
  if p_amount > v_profit then
    raise exception 'Kiasi kinazidi faida ya mwezi. Faida iliyobaki: %', round(greatest(v_profit, 0));
  end if;

  v_wallet := public.fn_drink_wallet_balance(p_branch_id);
  if p_amount > v_wallet then
    raise exception 'Wallet ya soda haitoshi. Salio: %', round(greatest(v_wallet, 0));
  end if;

  insert into public.drink_profit_withdrawals (business_id, branch_id, profit_month, amount, description, created_by)
  values (v_business, p_branch_id, p_month, p_amount, v_note, auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'PROFIT_OUT', p_amount, 'Faida ya soda · ' || p_month || ' · ' || v_note, auth.uid());

  return jsonb_build_object('success', true, 'amount', p_amount, 'profit_left', v_profit - p_amount);
end;
$$;

revoke all on function public.fn_drink_month_profit(uuid, text) from public;
revoke all on function public.fn_drink_withdraw_profit(uuid, text, numeric, text) from public;
grant execute on function public.fn_drink_month_profit(uuid, text) to authenticated;
grant execute on function public.fn_drink_withdraw_profit(uuid, text, numeric, text) to authenticated;
