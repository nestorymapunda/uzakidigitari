-- Damaged drinks reduce that month's drink profit by the recorded selling loss.
-- They no longer reduce the drinks wallet.
-- Existing DAMAGE wallet rows are removed so past losses stop reducing the wallet.

delete from public.drink_wallet_entries
where kind = 'DAMAGE';

create or replace function public.fn_drink_record_damage(
  p_branch_id uuid,
  p_category text,
  p_product_name text,
  p_pieces numeric,
  p_damaged_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_name text;
  v_left numeric;
  v_sell numeric;
  v_amount numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_category not in ('SODA', 'WATER_LARGE', 'WATER_SMALL', 'TAKEAWAY_SMALL', 'TAKEAWAY_LARGE', 'OTHER') then
    raise exception 'Aina ya kinywaji si sahihi';
  end if;
  if p_pieces is null or p_pieces <= 0 then
    raise exception 'Andika idadi';
  end if;

  v_name := case
    when p_category = 'SODA' then 'Soda'
    when p_category = 'WATER_LARGE' then 'Maji makubwa'
    when p_category = 'WATER_SMALL' then 'Maji madogo'
    when p_category = 'TAKEAWAY_SMALL' then 'Take away ndogo'
    when p_category = 'TAKEAWAY_LARGE' then 'Take away kubwa'
    else btrim(p_product_name)
  end;
  if v_name is null or v_name = '' then
    raise exception 'Chagua kinywaji kilichosajiliwa';
  end if;

  select sell_each into v_sell
  from public.drink_stock_entries
  where branch_id = p_branch_id
    and category = p_category
    and lower(btrim(product_name)) = lower(btrim(v_name))
  order by occurred_on desc, created_at desc
  limit 1;

  if v_sell is null then
    raise exception 'Kinywaji hiki hakijasajiliwa kwenye stock';
  end if;

  v_left := public.fn_drink_remaining(p_branch_id, p_category, v_name);
  if p_pieces > v_left then
    raise exception 'Stock ya % haitoshi. Iliyobaki: %', v_name, v_left;
  end if;

  v_amount := round(p_pieces * v_sell, 2);

  insert into public.drink_damages (
    business_id, branch_id, category, product_name, pieces, sell_each, amount, damaged_on, created_by
  ) values (
    v_business, p_branch_id, p_category, v_name, p_pieces, v_sell, v_amount, coalesce(p_damaged_on, current_date), auth.uid()
  );

  return jsonb_build_object('success', true, 'amount', v_amount, 'sell_each', v_sell);
end;
$$;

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

  select coalesce(sum(amount), 0)
    into v_damage
  from public.drink_damages
  where branch_id = p_branch_id
    and to_char(damaged_on, 'YYYY-MM') = p_month;

  select coalesce(sum(amount), 0)
    into v_withdrawn
  from public.drink_profit_withdrawals
  where branch_id = p_branch_id
    and profit_month = p_month;

  return coalesce(v_sell, 0) - coalesce(v_cost, 0) - coalesce(v_damage, 0) - coalesce(v_withdrawn, 0);
end;
$$;

revoke all on function public.fn_drink_record_damage(uuid, text, text, numeric, date) from public;
revoke all on function public.fn_drink_month_profit(uuid, text) from public;
grant execute on function public.fn_drink_record_damage(uuid, text, text, numeric, date) to authenticated;
grant execute on function public.fn_drink_month_profit(uuid, text) to authenticated;
