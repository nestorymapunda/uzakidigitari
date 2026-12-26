-- Product names are unique inside one branch, not across the whole business.
drop index if exists public.products_active_name_unique;

create or replace function public.guard_branch_product_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_branch uuid;
  v_product uuid;
begin
  if tg_table_name = 'inventory' then
    v_branch := new.branch_id;
    v_product := new.product_id;
    select lower(btrim(name)) into v_name from public.products where id = new.product_id;
    if v_name is null then
      return new;
    end if;
    if exists (
      select 1
      from public.inventory i
      join public.products p on p.id = i.product_id
      where i.branch_id = v_branch
        and i.product_id <> v_product
        and p.is_active = true
        and lower(btrim(p.name)) = v_name
    ) then
      raise exception 'Bidhaa yenye jina hilo tayari ipo kwenye tawi hili. Tumia jina tofauti.';
    end if;
    return new;
  end if;

  if tg_table_name = 'products' and (tg_op = 'UPDATE') then
    if exists (
      select 1
      from public.inventory mine
      join public.inventory other on other.branch_id = mine.branch_id and other.product_id <> new.id
      join public.products p on p.id = other.product_id
      where mine.product_id = new.id
        and p.is_active = true
        and lower(btrim(p.name)) = lower(btrim(new.name))
    ) then
      raise exception 'Bidhaa yenye jina hilo tayari ipo kwenye tawi hili. Tumia jina tofauti.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inventory_branch_product_name on public.inventory;
create trigger trg_inventory_branch_product_name
  before insert or update of branch_id, product_id on public.inventory
  for each row execute function public.guard_branch_product_name();

drop trigger if exists trg_products_branch_product_name on public.products;
create trigger trg_products_branch_product_name
  before update of name on public.products
  for each row execute function public.guard_branch_product_name();

create table if not exists public.wallet_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  order_number text not null,
  total numeric(14,2) not null check (total > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (business_id, order_number)
);

create table if not exists public.wallet_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.wallet_orders(id) on delete cascade,
  product_name text not null,
  quantity numeric(14,2) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) not null check (line_total >= 0)
);

create table if not exists public.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  kind text not null check (kind in ('DEPOSIT', 'ORDER', 'FROM_SAVINGS')),
  amount numeric(14,2) not null check (amount > 0),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  order_id uuid references public.wallet_orders(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.savings_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  kind text not null check (kind in ('SAVE', 'TO_WALLET', 'WITHDRAW')),
  amount numeric(14,2) not null check (amount > 0),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_wallet_entries_branch on public.wallet_entries (branch_id, created_at desc);
create index if not exists idx_wallet_orders_branch on public.wallet_orders (branch_id, created_at desc);
create index if not exists idx_savings_entries_branch on public.savings_entries (branch_id, created_at desc);

alter table public.wallet_orders enable row level security;
alter table public.wallet_order_items enable row level security;
alter table public.wallet_entries enable row level security;
alter table public.savings_entries enable row level security;

drop policy if exists "Members read wallet orders" on public.wallet_orders;
create policy "Members read wallet orders" on public.wallet_orders
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read wallet order items" on public.wallet_order_items;
create policy "Members read wallet order items" on public.wallet_order_items
  for select to authenticated using (
    exists (
      select 1 from public.wallet_orders o
      where o.id = order_id and public.is_business_member(o.business_id)
    )
  );

drop policy if exists "Members read wallet entries" on public.wallet_entries;
create policy "Members read wallet entries" on public.wallet_entries
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read savings entries" on public.savings_entries;
create policy "Members read savings entries" on public.savings_entries
  for select to authenticated using (public.is_business_member(business_id));

grant select on public.wallet_orders, public.wallet_order_items, public.wallet_entries, public.savings_entries to authenticated;
revoke insert, update, delete on public.wallet_orders, public.wallet_order_items, public.wallet_entries, public.savings_entries from authenticated, anon;

create or replace function public.fn_can_use_wallet(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members
    where business_id = p_business_id
      and user_id = auth.uid()
      and is_active = true
      and role in ('OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT', 'CASHIER')
  );
$$;

create or replace function public.fn_branch_cash_sales(p_branch_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(
    case
      when payment_method = 'CASH' then coalesce(nullif(cash_amount, 0), total)
      when payment_method = 'MCHANGANYIKO' then coalesce(cash_amount, 0)
      else 0
    end
  ), 0)
  from public.receipts r
  where r.branch_id = p_branch_id
    and r.status = 'COMPLETED'
    and public.is_business_member(r.business_id);
$$;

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
    + coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind in ('DEPOSIT', 'FROM_SAVINGS')), 0)
    - coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind = 'ORDER'), 0)
  else 0 end;
$$;

create or replace function public.fn_savings_balance(p_branch_id uuid)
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
    coalesce((select sum(amount) from public.savings_entries where branch_id = p_branch_id and kind = 'SAVE'), 0)
    - coalesce((select sum(amount) from public.savings_entries where branch_id = p_branch_id and kind in ('TO_WALLET', 'WITHDRAW')), 0)
  else 0 end;
$$;

create or replace function public.fn_wallet_deposit(
  p_business_id uuid,
  p_branch_id uuid,
  p_amount numeric,
  p_description text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.fn_can_use_wallet(p_business_id) then
    raise exception 'Huna ruhusa ya kutumia pochi';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi sahihi';
  end if;
  if p_description is null or char_length(btrim(p_description)) = 0 then
    raise exception 'Andika maelezo';
  end if;
  if not exists (select 1 from public.branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Tawi halipo';
  end if;
  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (p_business_id, p_branch_id, 'DEPOSIT', round(p_amount, 2), btrim(p_description), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.fn_wallet_place_order(
  p_business_id uuid,
  p_branch_id uuid,
  p_items jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_name text;
  v_qty numeric;
  v_price numeric;
  v_line numeric;
  v_total numeric := 0;
  v_balance numeric;
  v_order_id uuid;
  v_number text;
  v_count integer;
begin
  if not public.fn_can_use_wallet(p_business_id) then
    raise exception 'Huna ruhusa ya kutumia pochi';
  end if;
  if not exists (select 1 from public.branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Tawi halipo';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Ongeza angalau bidhaa moja kwenye oda';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_branch_id::text));

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_name := btrim(coalesce(v_item->>'product_name', ''));
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    if v_name = '' or v_qty is null or v_qty <= 0 or v_price is null or v_price < 0 then
      raise exception 'Kila bidhaa iwe na jina, idadi, na bei';
    end if;
    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  if v_total <= 0 then
    raise exception 'Jumla ya oda lazima iwe zaidi ya sifuri';
  end if;

  v_balance := public.fn_wallet_balance(p_branch_id);
  if v_balance < v_total then
    raise exception 'Pesa kwenye pochi hazitoshi. Weka pesa kwenye pochi au ghairi oda.';
  end if;

  select count(*) + 1 into v_count
  from public.wallet_orders
  where business_id = p_business_id
    and created_at >= date_trunc('year', now());
  v_number := 'ODA-' || to_char(now(), 'YYYY') || '-' || lpad(v_count::text, 5, '0');

  insert into public.wallet_orders (business_id, branch_id, order_number, total, created_by)
  values (p_business_id, p_branch_id, v_number, v_total, auth.uid())
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_name := btrim(v_item->>'product_name');
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    v_line := round(v_qty * v_price, 2);
    insert into public.wallet_order_items (order_id, product_name, quantity, unit_price, line_total)
    values (v_order_id, v_name, v_qty, v_price, v_line);
  end loop;

  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, order_id, created_by)
  values (p_business_id, p_branch_id, 'ORDER', v_total, 'Oda ' || v_number, v_order_id, auth.uid());

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total', v_total);
end;
$$;

create or replace function public.fn_savings_add(
  p_business_id uuid,
  p_branch_id uuid,
  p_amount numeric,
  p_description text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.fn_can_use_wallet(p_business_id) then
    raise exception 'Huna ruhusa ya kuhifadhi pesa';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi sahihi';
  end if;
  if p_description is null or char_length(btrim(p_description)) = 0 then
    raise exception 'Andika maelezo';
  end if;
  if not exists (select 1 from public.branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Tawi halipo';
  end if;
  insert into public.savings_entries (business_id, branch_id, kind, amount, description, created_by)
  values (p_business_id, p_branch_id, 'SAVE', round(p_amount, 2), btrim(p_description), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.fn_savings_move(
  p_business_id uuid,
  p_branch_id uuid,
  p_amount numeric,
  p_description text,
  p_kind text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_balance numeric;
begin
  if not public.fn_can_use_wallet(p_business_id) then
    raise exception 'Huna ruhusa ya kutumia pesa zilizohifadhiwa';
  end if;
  if p_kind not in ('TO_WALLET', 'WITHDRAW') then
    raise exception 'Hatua hii hairuhusiwi';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi sahihi';
  end if;
  if p_description is null or char_length(btrim(p_description)) = 0 then
    raise exception 'Andika maelezo';
  end if;
  if not exists (select 1 from public.branches where id = p_branch_id and business_id = p_business_id) then
    raise exception 'Tawi halipo';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_branch_id::text));
  v_balance := public.fn_savings_balance(p_branch_id);
  if v_balance < p_amount then
    raise exception 'Pesa zilizohifadhiwa hazitoshi';
  end if;

  insert into public.savings_entries (business_id, branch_id, kind, amount, description, created_by)
  values (p_business_id, p_branch_id, p_kind, round(p_amount, 2), btrim(p_description), auth.uid())
  returning id into v_id;

  if p_kind = 'TO_WALLET' then
    insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
    values (p_business_id, p_branch_id, 'FROM_SAVINGS', round(p_amount, 2), btrim(p_description), auth.uid());
  end if;
  return v_id;
end;
$$;

revoke all on function public.fn_can_use_wallet(uuid) from public;
revoke all on function public.fn_branch_cash_sales(uuid) from public;
revoke all on function public.fn_wallet_balance(uuid) from public;
revoke all on function public.fn_savings_balance(uuid) from public;
revoke all on function public.fn_wallet_deposit(uuid, uuid, numeric, text) from public;
revoke all on function public.fn_wallet_place_order(uuid, uuid, jsonb) from public;
revoke all on function public.fn_savings_add(uuid, uuid, numeric, text) from public;
revoke all on function public.fn_savings_move(uuid, uuid, numeric, text, text) from public;

grant execute on function public.fn_wallet_balance(uuid) to authenticated;
grant execute on function public.fn_savings_balance(uuid) to authenticated;
grant execute on function public.fn_branch_cash_sales(uuid) to authenticated;
grant execute on function public.fn_wallet_deposit(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.fn_wallet_place_order(uuid, uuid, jsonb) to authenticated;
grant execute on function public.fn_savings_add(uuid, uuid, numeric, text) to authenticated;
grant execute on function public.fn_savings_move(uuid, uuid, numeric, text, text) to authenticated;
