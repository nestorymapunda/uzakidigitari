-- Removing drink stock counts as a sale. Daily sales can be entered as cash and a date only.

alter table public.drink_sales drop constraint if exists drink_sales_pieces_check;
alter table public.drink_sales
  add constraint drink_sales_pieces_check check (pieces >= 0);

create or replace function public.fn_drink_remove_stock(
  p_branch_id uuid,
  p_category text,
  p_product_name text,
  p_pack_kind text,
  p_pack_count numeric,
  p_sold_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_size numeric;
  v_pieces numeric;
begin
  perform public.fn_drink_branch_ok(p_branch_id);
  if p_category not in ('SODA', 'WATER_LARGE', 'WATER_SMALL', 'TAKEAWAY_SMALL', 'TAKEAWAY_LARGE', 'OTHER') then
    raise exception 'Aina ya kinywaji si sahihi';
  end if;
  if p_pack_kind not in ('CRETE', 'CARTON', 'ONE') then
    raise exception 'Chagua crete, carton, au moja moja';
  end if;
  if p_category = 'SODA' and p_pack_kind = 'CARTON' then
    raise exception 'Soda huondolewa kwa crete au moja moja';
  end if;
  if p_category <> 'SODA' and p_pack_kind = 'CRETE' then
    raise exception 'Kinywaji hiki huondolewa kwa carton au moja moja';
  end if;
  if p_pack_count is null or p_pack_count <= 0 then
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
    raise exception 'Chagua bidhaa';
  end if;

  v_size := case when p_pack_kind = 'CRETE' then 24 when p_pack_kind = 'CARTON' then 12 else 1 end;
  v_pieces := p_pack_count * v_size;

  return public.fn_drink_record_sale(p_branch_id, p_category, v_name, v_pieces, p_sold_on);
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
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha mauzo';
  end if;

  insert into public.drink_sales (business_id, branch_id, category, product_name, pieces, amount, sold_on, created_by)
  values (v_business, p_branch_id, 'OTHER', 'Mauzo ya siku', 0, p_amount, coalesce(p_sold_on, current_date), auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SALE', p_amount, 'Mauzo ya siku', auth.uid());

  return jsonb_build_object('success', true, 'amount', p_amount);
end;
$$;

grant execute on function public.fn_drink_remove_stock(uuid, text, text, text, numeric, date) to authenticated;
grant execute on function public.fn_drink_record_cash_sale(uuid, numeric, date) to authenticated;
