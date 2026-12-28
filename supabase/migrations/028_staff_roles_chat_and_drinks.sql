-- Staff can hold extra roles, chat alerts reach Arifa, and drinks have their own stock and wallet.

alter table public.business_members
  add column if not exists extra_roles text[] not null default '{}';

alter table public.business_members
  drop constraint if exists business_members_extra_roles_check;

alter table public.business_members
  add constraint business_members_extra_roles_check
  check (
    extra_roles <@ array['MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT']::text[]
    and not (role = any (extra_roles))
  );

create or replace function public.fn_set_employee_roles(p_member_id uuid, p_extra_roles text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member record;
  v_roles text[];
begin
  select * into v_member from public.business_members where id = p_member_id;
  if not found then
    raise exception 'Mfanyakazi haonekani';
  end if;
  if not public.is_business_admin(v_member.business_id) then
    raise exception 'Huna ruhusa ya kubadilisha wadhifa';
  end if;
  if v_member.role = 'OWNER_ADMIN' then
    raise exception 'Huwezi kubadilisha wadhifa wa Mmiliki/Admin';
  end if;

  v_roles := coalesce(p_extra_roles, '{}');
  if exists (
    select 1 from unnest(v_roles) role_name
    where role_name not in ('MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT')
       or role_name = v_member.role
  ) then
    raise exception 'Wadhifa wa ziada si sahihi';
  end if;

  update public.business_members
  set extra_roles = v_roles
  where id = p_member_id;

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_update_employee(
  p_member_id uuid,
  p_full_name text,
  p_phone text,
  p_wadhifa text,
  p_role text,
  p_branch_id uuid,
  p_is_active boolean,
  p_permissions text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member record;
begin
  select * into v_member from public.business_members where id = p_member_id;
  if not found then raise exception 'Mfanyakazi haonekani'; end if;

  if not public.is_business_admin(v_member.business_id) then
    raise exception 'Huna ruhusa ya kubadilisha taarifa za mfanyakazi';
  end if;

  if v_member.role = 'OWNER_ADMIN' then
    raise exception 'Huwezi kubadilisha wadhifa wa Mmiliki/Admin';
  end if;

  if p_role not in ('MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') then
    raise exception 'Wadhifa si sahihi';
  end if;

  update public.business_members set
    wadhifa = p_wadhifa,
    role = p_role,
    is_active = p_is_active,
    extra_roles = array(select role_name from unnest(extra_roles) role_name where role_name <> p_role),
    branch_id = case when p_branch_id = '00000000-0000-0000-0000-000000000000' then null else p_branch_id end
  where id = p_member_id;

  update public.profiles set full_name = p_full_name, phone = p_phone, updated_at = now()
  where id = v_member.user_id;

  delete from public.employee_permissions where member_id = p_member_id;
  if array_length(p_permissions, 1) > 0 then
    insert into public.employee_permissions (business_id, member_id, permission, granted_by)
    select v_member.business_id, p_member_id, unnest(p_permissions), auth.uid();
  end if;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (v_member.business_id, auth.uid(), 'EMPLOYEE_UPDATED', 'business_members', p_member_id::text,
    jsonb_build_object('full_name', p_full_name, 'role', p_role, 'is_active', p_is_active, 'permissions', p_permissions));

  return jsonb_build_object('success', true);
end;
$$;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check
  check (type = any (array['LOW_STOCK', 'TRANSFER_PENDING', 'TRANSFER_RECEIVED', 'LARGE_SALE', 'CHAT_MESSAGE']));

create or replace function public.fn_notify_staff_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_preview text;
begin
  select coalesce(nullif(btrim(full_name), ''), 'Mfanyakazi') into v_name
  from public.profiles where id = new.sender_id;

  v_preview := left(btrim(new.body), 140);
  insert into public.notifications (business_id, branch_id, type, message, is_read)
  select new.business_id, b.id, 'CHAT_MESSAGE',
    coalesce(v_name, 'Mfanyakazi') || ' ametuma ujumbe: ' || v_preview,
    false
  from public.branches b
  where b.business_id = new.business_id
    and b.is_active = true;

  return new;
end;
$$;

drop trigger if exists trg_notify_staff_message on public.staff_messages;
create trigger trg_notify_staff_message
  after insert on public.staff_messages
  for each row execute function public.fn_notify_staff_message();

create or replace function public.fn_clear_my_chats(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'Huna ruhusa ya kufuta mazungumzo haya';
  end if;

  insert into public.staff_message_hides (message_id, user_id)
  select m.id, auth.uid()
  from public.staff_messages m
  where m.business_id = p_business_id
  on conflict do nothing;

  update public.notifications
  set is_read = true
  where business_id = p_business_id
    and type = 'CHAT_MESSAGE'
    and is_read = false;

  return jsonb_build_object('success', true);
end;
$$;

alter table public.wallet_entries drop constraint if exists wallet_entries_kind_check;
alter table public.wallet_entries
  add constraint wallet_entries_kind_check
  check (kind = any (array['DEPOSIT', 'ORDER', 'FROM_SAVINGS', 'DEBT_PAYMENT', 'SODA_LOAN', 'SODA_REPAY', 'SODA_ORDER']));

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
    + coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind in ('DEPOSIT', 'FROM_SAVINGS', 'SODA_REPAY')), 0)
    - coalesce((select sum(amount) from public.wallet_entries where branch_id = p_branch_id and kind in ('ORDER', 'SODA_LOAN')), 0)
  else 0 end;
$$;

create table if not exists public.drink_stock_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  category text not null check (category in ('SODA', 'WATER_LARGE', 'WATER_SMALL', 'TAKEAWAY_SMALL', 'TAKEAWAY_LARGE', 'OTHER')),
  product_name text not null,
  pack_kind text not null check (pack_kind in ('CRETE', 'CARTON', 'ONE')),
  pack_count numeric(14,2) not null check (pack_count > 0),
  pieces numeric(14,2) not null check (pieces > 0),
  buy_total numeric(14,2) not null check (buy_total >= 0),
  sell_each numeric(14,2) not null check (sell_each >= 0),
  occurred_on date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.drink_sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  category text not null,
  product_name text not null,
  pieces numeric(14,2) not null check (pieces > 0),
  amount numeric(14,2) not null check (amount >= 0),
  sold_on date not null default current_date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.drink_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  kind text not null check (kind in ('DEPOSIT', 'SALE', 'LOAN_IN', 'ORDER', 'LOAN_OUT')),
  amount numeric(14,2) not null check (amount > 0),
  description text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.drink_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  order_number text not null,
  product_name text not null,
  pack_kind text not null check (pack_kind in ('CRETE', 'CARTON')),
  pack_count numeric(14,2) not null check (pack_count > 0),
  pieces numeric(14,2) not null check (pieces > 0),
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  total numeric(14,2) not null check (total > 0),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (business_id, order_number)
);

create index if not exists drink_stock_branch_date_idx on public.drink_stock_entries (branch_id, occurred_on desc);
create index if not exists drink_sales_branch_date_idx on public.drink_sales (branch_id, sold_on desc);
create index if not exists drink_wallet_branch_idx on public.drink_wallet_entries (branch_id, created_at desc);
create index if not exists drink_orders_branch_idx on public.drink_orders (branch_id, created_at desc);

alter table public.drink_stock_entries enable row level security;
alter table public.drink_sales enable row level security;
alter table public.drink_wallet_entries enable row level security;
alter table public.drink_orders enable row level security;

drop policy if exists "Members read drink stock" on public.drink_stock_entries;
create policy "Members read drink stock" on public.drink_stock_entries
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read drink sales" on public.drink_sales;
create policy "Members read drink sales" on public.drink_sales
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read drink wallet" on public.drink_wallet_entries;
create policy "Members read drink wallet" on public.drink_wallet_entries
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members read drink orders" on public.drink_orders;
create policy "Members read drink orders" on public.drink_orders
  for select to authenticated using (public.is_business_member(business_id));

create or replace function public.fn_drink_branch_ok(p_branch_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_business uuid;
begin
  select business_id into v_business from public.branches where id = p_branch_id and is_active = true;
  if v_business is null or not public.is_business_member(v_business) then
    raise exception 'Tawi hili halipo kwenye biashara yako';
  end if;
  return v_business;
end;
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
  ), 0);
end;
$$;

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
      and lower(btrim(product_name)) = lower(btrim(p_product_name))
  ), 0);
$$;

create or replace function public.fn_drink_unit_cost(p_branch_id uuid, p_product_name text)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case when coalesce(sum(pieces), 0) = 0 then 0
    else round(sum(buy_total) / sum(pieces), 2)
  end
  from public.drink_stock_entries
  where branch_id = p_branch_id
    and lower(btrim(product_name)) = lower(btrim(p_product_name));
$$;

create or replace function public.fn_drink_add_stock(
  p_branch_id uuid,
  p_category text,
  p_product_name text,
  p_pack_kind text,
  p_pack_count numeric,
  p_buy_total numeric,
  p_sell_each numeric,
  p_occurred_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_name text;
  v_pieces numeric;
  v_size numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_category not in ('SODA', 'WATER_LARGE', 'WATER_SMALL', 'TAKEAWAY_SMALL', 'TAKEAWAY_LARGE', 'OTHER') then
    raise exception 'Aina ya kinywaji si sahihi';
  end if;
  if p_pack_kind not in ('CRETE', 'CARTON', 'ONE') then
    raise exception 'Chagua crete, carton, au moja moja';
  end if;
  if p_category = 'SODA' and p_pack_kind = 'CARTON' then
    raise exception 'Soda huongezwa kwa crete au moja moja';
  end if;
  if p_category <> 'SODA' and p_pack_kind = 'CRETE' then
    raise exception 'Kinywaji hiki huongezwa kwa carton au moja moja';
  end if;
  if p_pack_count is null or p_pack_count <= 0 then
    raise exception 'Andika idadi';
  end if;
  if p_buy_total is null or p_buy_total < 0 or p_sell_each is null or p_sell_each < 0 then
    raise exception 'Bei si sahihi';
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
    raise exception 'Andika jina la bidhaa';
  end if;

  v_size := case when p_pack_kind = 'CRETE' then 24 when p_pack_kind = 'CARTON' then 12 else 1 end;
  v_pieces := p_pack_count * v_size;

  insert into public.drink_stock_entries (
    business_id, branch_id, category, product_name, pack_kind, pack_count, pieces, buy_total, sell_each, occurred_on, created_by
  ) values (
    v_business, p_branch_id, p_category, v_name, p_pack_kind, p_pack_count, v_pieces, p_buy_total, p_sell_each,
    coalesce(p_occurred_on, current_date), auth.uid()
  );

  return jsonb_build_object('success', true, 'pieces', v_pieces);
end;
$$;

create or replace function public.fn_drink_record_sale(
  p_branch_id uuid,
  p_category text,
  p_product_name text,
  p_pieces numeric,
  p_sold_on date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_left numeric;
  v_sell numeric;
  v_amount numeric;
  v_name text;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  v_name := btrim(p_product_name);
  if v_name = '' or p_pieces is null or p_pieces <= 0 then
    raise exception 'Andika kinywaji na idadi iliyouzwa';
  end if;

  v_left := public.fn_drink_remaining(p_branch_id, p_category, v_name);
  if p_pieces > v_left then
    raise exception 'Stock ya % haitoshi. Iliyobaki: %', v_name, v_left;
  end if;

  select sell_each into v_sell
  from public.drink_stock_entries
  where branch_id = p_branch_id
    and category = p_category
    and lower(btrim(product_name)) = lower(v_name)
  order by occurred_on desc, created_at desc
  limit 1;

  if v_sell is null then
    raise exception 'Ongeza stock ya % kwanza', v_name;
  end if;

  v_amount := round(p_pieces * v_sell, 2);

  insert into public.drink_sales (business_id, branch_id, category, product_name, pieces, amount, sold_on, created_by)
  values (v_business, p_branch_id, p_category, v_name, p_pieces, v_amount, coalesce(p_sold_on, current_date), auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SALE', v_amount, 'Mauzo ya ' || v_name || ' · vipande ' || p_pieces, auth.uid());

  return jsonb_build_object('success', true, 'amount', v_amount);
end;
$$;

create or replace function public.fn_drink_deposit(p_branch_id uuid, p_amount numeric, p_description text)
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
    raise exception 'Weka kiasi sahihi';
  end if;
  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'DEPOSIT', p_amount, coalesce(nullif(btrim(p_description), ''), 'Deposit kwenye wallet ya soda'), auth.uid());
  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_drink_borrow(p_branch_id uuid, p_amount numeric, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_balance numeric;
  v_note text;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha kukopa';
  end if;
  v_balance := public.fn_wallet_balance(p_branch_id);
  if p_amount > v_balance then
    raise exception 'Wallet haina pesa za kutosha. Iliyopo: %', v_balance;
  end if;
  v_note := coalesce(nullif(btrim(p_description), ''), 'Mkopo kutoka wallet kwenda wallet ya soda');

  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SODA_LOAN', p_amount, v_note, auth.uid());

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'LOAN_IN', p_amount, v_note, auth.uid());

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_drink_repay(p_branch_id uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
  v_soda numeric;
  v_loan numeric;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Weka kiasi cha kurudisha';
  end if;
  v_soda := public.fn_drink_wallet_balance(p_branch_id);
  if p_amount > v_soda then
    raise exception 'Wallet ya soda haina pesa za kutosha';
  end if;

  select coalesce(sum(case when kind = 'SODA_LOAN' then amount when kind = 'SODA_REPAY' then -amount else 0 end), 0)
    into v_loan
  from public.wallet_entries
  where branch_id = p_branch_id;

  if p_amount > v_loan then
    raise exception 'Kiasi kinazidi mkopo uliobaki: %', v_loan;
  end if;

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'LOAN_OUT', p_amount, 'Rudisha mkopo kwenye wallet', auth.uid());

  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SODA_REPAY', p_amount, 'Mkopo wa vinywaji umerudishwa', auth.uid());

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.fn_drink_place_order(
  p_branch_id uuid,
  p_product_name text,
  p_pack_kind text,
  p_pack_count numeric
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
  v_cost numeric;
  v_total numeric;
  v_soda numeric;
  v_number text;
begin
  v_business := public.fn_drink_branch_ok(p_branch_id);
  v_name := btrim(p_product_name);
  if v_name = '' then
    raise exception 'Andika jina la kinywaji';
  end if;
  if p_pack_kind not in ('CRETE', 'CARTON') then
    raise exception 'Chagua crete au carton';
  end if;
  if p_pack_count is null or p_pack_count <= 0 then
    raise exception 'Andika idadi ya crete au carton';
  end if;

  v_cost := public.fn_drink_unit_cost(p_branch_id, v_name);
  if v_cost is null or v_cost <= 0 then
    raise exception 'Ongeza stock ya % kwanza ili bei ya ununuzi ijulikane', v_name;
  end if;

  v_size := case when p_pack_kind = 'CRETE' then 24 else 12 end;
  v_pieces := p_pack_count * v_size;
  v_total := round(v_pieces * v_cost, 2);
  v_soda := public.fn_drink_wallet_balance(p_branch_id);

  if v_total > v_soda then
    return jsonb_build_object(
      'success', false,
      'needs_funds', true,
      'total', v_total,
      'balance', v_soda,
      'shortfall', v_total - v_soda,
      'message', 'Wallet ya soda haina pesa za kutosha. Ongeza pesa au kopa kutoka wallet.'
    );
  end if;

  v_number := 'VIN-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  insert into public.drink_orders (
    business_id, branch_id, order_number, product_name, pack_kind, pack_count, pieces, unit_cost, total, created_by
  ) values (
    v_business, p_branch_id, v_number, v_name, p_pack_kind, p_pack_count, v_pieces, v_cost, v_total, auth.uid()
  );

  insert into public.drink_wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'ORDER', v_total, 'Oda ' || v_number || ' · ' || v_name, auth.uid());

  insert into public.wallet_entries (business_id, branch_id, kind, amount, description, created_by)
  values (v_business, p_branch_id, 'SODA_ORDER', v_total, 'Malipo ya oda ya vinywaji ' || v_number || ' kutoka wallet ya soda', auth.uid());

  return jsonb_build_object('success', true, 'order_number', v_number, 'total', v_total);
end;
$$;

grant execute on function public.fn_set_employee_roles(uuid, text[]) to authenticated;
grant execute on function public.fn_clear_my_chats(uuid) to authenticated;
grant execute on function public.fn_drink_wallet_balance(uuid) to authenticated;
grant execute on function public.fn_drink_add_stock(uuid, text, text, text, numeric, numeric, numeric, date) to authenticated;
grant execute on function public.fn_drink_record_sale(uuid, text, text, numeric, date) to authenticated;
grant execute on function public.fn_drink_deposit(uuid, numeric, text) to authenticated;
grant execute on function public.fn_drink_borrow(uuid, numeric, text) to authenticated;
grant execute on function public.fn_drink_repay(uuid, numeric) to authenticated;
grant execute on function public.fn_drink_place_order(uuid, text, text, numeric) to authenticated;
