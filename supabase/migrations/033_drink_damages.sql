-- Damaged drinks are recorded from registered stock.
-- The selling value is stored and taken out of the soda wallet.

create table if not exists public.drink_damages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  category text not null,
  product_name text not null,
  pieces numeric(14,2) not null check (pieces > 0),
  sell_each numeric(14,2) not null check (sell_each >= 0),
  amount numeric(14,2) not null check (amount >= 0),
  damaged_on date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists drink_damages_branch_date_idx
  on public.drink_damages (branch_id, damaged_on desc);

alter table public.drink_damages enable row level security;

drop policy if exists "Members read drink damages" on public.drink_damages;
create policy "Members read drink damages" on public.drink_damages
  for select to authenticated using (public.is_business_member(business_id));

grant select on public.drink_damages to authenticated;

alter table public.drink_wallet_entries drop constraint if exists drink_wallet_entries_kind_check;
alter table public.drink_wallet_entries
  add constraint drink_wallet_entries_kind_check
  check (kind in ('DEPOSIT', 'SALE', 'LOAN_IN', 'ORDER', 'LOAN_OUT', 'DAMAGE'));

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
  ), 0)
  - coalesce((
    select sum(pieces) from public.drink_damages
    where branch_id = p_branch_id
      and category = p_category
      and lower(btrim(product_name)) = lower(btrim(p_product_name))
  ), 0);
$$;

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

  if v_amount > 0 then
    insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
    values (
      v_business,
      p_branch_id,
      'DAMAGE',
      v_amount,
      'Vinywaji vilivyoharibika · ' || v_name,
      auth.uid()
    );
  end if;

  return jsonb_build_object('success', true, 'amount', v_amount, 'sell_each', v_sell);
end;
$$;

revoke all on function public.fn_drink_record_damage(uuid, text, text, numeric, date) from public;
grant execute on function public.fn_drink_record_damage(uuid, text, text, numeric, date) to authenticated;
