-- Stock removals are listed on their own. Unpaid drink deni stays out of sales totals until it is paid.

create table if not exists public.drink_stock_removals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  category text not null,
  product_name text not null,
  pack_kind text not null check (pack_kind in ('CRETE', 'CARTON', 'ONE')),
  pack_count numeric(14,2) not null check (pack_count > 0),
  pieces numeric(14,2) not null check (pieces > 0),
  removed_on date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.drink_deni (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  customer_name text not null,
  amount numeric(14,2) not null check (amount > 0),
  sold_on date not null default current_date,
  is_paid boolean not null default false,
  paid_on date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists drink_stock_removals_branch_date_idx on public.drink_stock_removals (branch_id, removed_on desc);
create index if not exists drink_deni_branch_date_idx on public.drink_deni (branch_id, sold_on desc);

alter table public.drink_stock_removals enable row level security;
alter table public.drink_deni enable row level security;

drop policy if exists "Members read drink removals" on public.drink_stock_removals;
create policy "Members read drink removals" on public.drink_stock_removals
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read drink deni" on public.drink_deni;
create policy "Members read drink deni" on public.drink_deni
  for select to authenticated using (public.is_business_member(business_id));

grant select on public.drink_stock_removals to authenticated;
grant select on public.drink_deni to authenticated;

create or replace function public.fn_drink_remaining(p_branch_id uuid, p_category text, p_product_name text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select sum(pieces) from public.drink_stock_entries
    where branch_id = p_branch_id
      and category = p_category
      and lower(btrim(product_name)) = lower(btrim(p_product_name))
  ), 0)
  - coalesce((
    select sum(pieces) from public.drink_sales
    where branch_id = p_branch_id
      and category = p_category
      and pieces > 0
      and lower(btrim(product_name)) = lower(btrim(p_product_name))
  ), 0)
  - coalesce((
    select sum(pieces) from public.drink_stock_removals
    where branch_id = p_branch_id
      and category = p_category
      and lower(btrim(product_name)) = lower(btrim(p_product_name))
  ), 0);
$$;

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
  v_business uuid;
  v_name text;
  v_size numeric;
  v_pieces numeric;
  v_left numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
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
  v_left := public.fn_drink_remaining(p_branch_id, p_category, v_name);
  if v_pieces > v_left then
    raise exception 'Stock ya % haitoshi. Iliyobaki: %', v_name, v_left;
  end if;

  insert into public.drink_stock_removals (
    business_id, branch_id, category, product_name, pack_kind, pack_count, pieces, removed_on, created_by
  ) values (
    v_business, p_branch_id, p_category, v_name, p_pack_kind, p_pack_count, v_pieces, coalesce(p_sold_on, current_date), auth.uid()
  );

  return jsonb_build_object('success', true, 'pieces', v_pieces);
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
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  v_name := btrim(p_customer_name);
  if v_name = '' then
    raise exception 'Andika jina la mteja';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha deni';
  end if;

  insert into public.drink_deni (business_id, branch_id, customer_name, amount, sold_on, created_by)
  values (v_business, p_branch_id, v_name, p_amount, coalesce(p_sold_on, current_date), auth.uid());

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_drink_pay_deni(p_deni_id uuid, p_paid_on date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deni record;
  v_paid_on date;
begin
  select * into v_deni from public.drink_deni where id = p_deni_id;
  if not found then
    raise exception 'Deni halionekani';
  end if;
  perform public.fn_drink_branch_ok(v_deni.branch_id);
  if v_deni.is_paid then
    raise exception 'Deni hili tayari limelipwa';
  end if;

  v_paid_on := coalesce(p_paid_on, current_date);

  update public.drink_deni
  set is_paid = true, paid_on = v_paid_on
  where id = p_deni_id;

  insert into public.drink_sales (business_id, branch_id, category, product_name, pieces, amount, sold_on, created_by)
  values (v_deni.business_id, v_deni.branch_id, 'OTHER', 'Deni la ' || v_deni.customer_name, 0, v_deni.amount, v_paid_on, auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_deni.business_id, v_deni.branch_id, 'SALE', v_deni.amount, 'Malipo ya deni · ' || v_deni.customer_name, auth.uid());

  return jsonb_build_object('success', true);
end;
$$;

grant execute on function public.fn_drink_record_deni(uuid, text, numeric, date) to authenticated;
grant execute on function public.fn_drink_pay_deni(uuid, date) to authenticated;
