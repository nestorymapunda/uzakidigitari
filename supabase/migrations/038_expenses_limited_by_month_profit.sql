-- Expenses cannot exceed the remaining monthly profit for the expense month.

create or replace function public.fn_month_profit(p_branch_id uuid, p_month text)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_goods numeric;
  v_expenses numeric;
begin
  select business_id into v_business
  from public.branches
  where id = p_branch_id and is_active = true;

  if v_business is null or not public.is_business_member(v_business) then
    raise exception 'Tawi hili halipo kwenye biashara yako';
  end if;

  if p_month is null or p_month !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'Chagua mwezi';
  end if;

  select coalesce(sum(ri.line_total - coalesce(p.cost_price, 0) * ri.quantity), 0)
    into v_goods
  from public.receipt_items ri
  join public.receipts r on r.id = ri.receipt_id
  left join public.products p on p.id = ri.product_id
  where r.branch_id = p_branch_id
    and r.status = 'COMPLETED'
    and to_char(r.created_at at time zone 'Africa/Dar_es_Salaam', 'YYYY-MM') = p_month;

  select coalesce(sum(e.amount), 0)
    into v_expenses
  from public.expenses e
  where e.branch_id = p_branch_id
    and to_char(e.expense_date, 'YYYY-MM') = p_month;

  return coalesce(v_goods, 0) - coalesce(v_expenses, 0);
end;
$$;

create or replace function public.fn_expenses_limit_by_profit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month text;
  v_profit numeric;
begin
  if new.amount is null or new.amount <= 0 then
    raise exception 'Kiasi lazima kiwe zaidi ya sifuri';
  end if;

  perform 1 from public.branches where id = new.branch_id for update;

  v_month := to_char(new.expense_date, 'YYYY-MM');
  v_profit := public.fn_month_profit(new.branch_id, v_month);

  if tg_op = 'UPDATE' and old.branch_id = new.branch_id and to_char(old.expense_date, 'YYYY-MM') = v_month then
    v_profit := v_profit + old.amount;
  end if;

  if new.amount > v_profit then
    raise exception 'Kiasi kinazidi faida ya mwezi. Faida iliyobaki: %', round(greatest(v_profit, 0));
  end if;

  return new;
end;
$$;

drop trigger if exists expenses_limit_by_profit on public.expenses;
create trigger expenses_limit_by_profit
before insert or update of amount, expense_date, branch_id
on public.expenses
for each row
execute function public.fn_expenses_limit_by_profit();

revoke all on function public.fn_month_profit(uuid, text) from public;
revoke all on function public.fn_expenses_limit_by_profit() from public;
grant execute on function public.fn_month_profit(uuid, text) to authenticated;
