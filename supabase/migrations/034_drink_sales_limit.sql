-- Daily drink sales and deni cannot exceed the selling value of stock already removed.

create or replace function public.fn_drink_sale_room(p_branch_id uuid)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sell numeric;
  v_used numeric;
begin
  perform public.fn_drink_branch_ok(p_branch_id);

  with prices as (
    select
      category,
      lower(product_name) as product_name,
      sum(pieces * sell_each) / nullif(sum(pieces), 0) as sell_avg
    from public.drink_stock_entries
    where branch_id = p_branch_id
    group by category, lower(product_name)
  )
  select coalesce(sum(round(r.pieces * coalesce(p.sell_avg, 0))), 0)
    into v_sell
  from public.drink_stock_removals r
  left join prices p
    on p.category = r.category
   and p.product_name = lower(r.product_name)
  where r.branch_id = p_branch_id;

  select
    coalesce((select sum(amount) from public.drink_sales where branch_id = p_branch_id), 0)
    + coalesce((select sum(amount) from public.drink_deni where branch_id = p_branch_id and not is_paid), 0)
    into v_used;

  return greatest(v_sell - v_used, 0);
end;
$$;

create or replace function public.fn_drink_record_cash_sale(
  p_branch_id uuid,
  p_amount numeric,
  p_sold_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_room numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha mauzo';
  end if;

  v_room := public.fn_drink_sale_room(p_branch_id);
  if p_amount > v_room then
    raise exception 'Pesa hizi zinazidi thamani ya stock iliyoondolewa. Unaweza kuweka hadi %', round(v_room);
  end if;

  insert into public.drink_sales (business_id, branch_id, category, product_name, pieces, amount, sold_on, created_by)
  values (v_business, p_branch_id, 'OTHER', 'Mauzo ya siku', 0, p_amount, coalesce(p_sold_on, current_date), auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SALE', p_amount, 'Mauzo ya siku', auth.uid());

  return jsonb_build_object('success', true, 'amount', p_amount);
end;
$$;

create or replace function public.fn_drink_record_deni(
  p_branch_id uuid,
  p_customer_name text,
  p_amount numeric,
  p_sold_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_name text;
  v_room numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  v_name := btrim(p_customer_name);
  if v_name = '' then
    raise exception 'Andika jina la mteja';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha deni';
  end if;

  v_room := public.fn_drink_sale_room(p_branch_id);
  if p_amount > v_room then
    raise exception 'Pesa hizi zinazidi thamani ya stock iliyoondolewa. Unaweza kuweka hadi %', round(v_room);
  end if;

  insert into public.drink_deni (business_id, branch_id, customer_name, amount, sold_on, created_by)
  values (v_business, p_branch_id, v_name, p_amount, coalesce(p_sold_on, current_date), auth.uid());

  return jsonb_build_object('success', true);
end;
$$;

revoke all on function public.fn_drink_sale_room(uuid) from public;
grant execute on function public.fn_drink_sale_room(uuid) to authenticated;
grant execute on function public.fn_drink_record_cash_sale(uuid, numeric, date) to authenticated;
grant execute on function public.fn_drink_record_deni(uuid, text, numeric, date) to authenticated;
