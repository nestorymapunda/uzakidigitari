-- ============================================================
-- UZA KIDIGITALI — Migration 002: Row Level Security
-- ============================================================

-- Enable RLS on all tables
alter table public.businesses enable row level security;
alter table public.branches enable row level security;
alter table public.business_members enable row level security;
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.inventory enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.customers enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.mpesa_transactions enable row level security;
alter table public.till_reconciliations enable row level security;
alter table public.suppliers enable row level security;
alter table public.expenses enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- ============================================================
-- HELPER FUNCTIONS
-- ============================================================

-- Is the current user a member of the given business?
create or replace function public.is_business_member(target_business_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and is_active = true
  );
$$;

-- What role does current user have in a business?
create or replace function public.my_role(target_business_id uuid)
returns text language sql security definer stable as $$
  select role from public.business_members
  where business_id = target_business_id
    and user_id = auth.uid()
    and is_active = true
  limit 1;
$$;

-- Is current user admin/manager of a business?
create or replace function public.is_admin_or_manager(target_business_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and is_active = true
      and role in ('OWNER_ADMIN','MANAGER')
  );
$$;

-- ============================================================
-- PROFILES
-- ============================================================
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select using (id = auth.uid());
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update using (id = auth.uid());

-- ============================================================
-- BUSINESSES
-- ============================================================
drop policy if exists "Members read own businesses" on public.businesses;
create policy "Members read own businesses" on public.businesses
  for select using (is_business_member(id));

drop policy if exists "Owner can update business" on public.businesses;
create policy "Owner can update business" on public.businesses
  for update using (owner_id = auth.uid());

drop policy if exists "Authenticated users create businesses" on public.businesses;
create policy "Authenticated users create businesses" on public.businesses
  for insert with check (auth.uid() = owner_id);

-- No DELETE policy — businesses are never hard-deleted
-- ============================================================
-- BRANCHES
-- ============================================================
drop policy if exists "Members read branches" on public.branches;
create policy "Members read branches" on public.branches
  for select using (is_business_member(business_id));

drop policy if exists "Admins manage branches" on public.branches;
create policy "Admins manage branches" on public.branches
  for all using (is_admin_or_manager(business_id));

-- ============================================================
-- BUSINESS MEMBERS
-- ============================================================
drop policy if exists "Members read membership" on public.business_members;
create policy "Members read membership" on public.business_members
  for select using (is_business_member(business_id) or user_id = auth.uid());

drop policy if exists "Admins manage members" on public.business_members;
create policy "Admins manage members" on public.business_members
  for all using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = business_members.business_id
        and bm.user_id = auth.uid()
        and bm.role = 'OWNER_ADMIN'
        and bm.is_active = true
    )
  );

drop policy if exists "Users insert own membership on business creation" on public.business_members;
create policy "Users insert own membership on business creation" on public.business_members
  for insert with check (user_id = auth.uid());

-- ============================================================
-- PRODUCTS
-- ============================================================
drop policy if exists "Members read products" on public.products;
create policy "Members read products" on public.products
  for select using (is_business_member(business_id));

drop policy if exists "Privileged users manage products" on public.products;
create policy "Privileged users manage products" on public.products
  for all using (
    exists (
      select 1 from public.business_members
      where business_id = products.business_id
        and user_id = auth.uid()
        and role in ('OWNER_ADMIN','MANAGER','STOREKEEPER')
        and is_active = true
    )
  );

-- ============================================================
-- INVENTORY
-- ============================================================
drop policy if exists "Members read inventory" on public.inventory;
create policy "Members read inventory" on public.inventory
  for select using (is_business_member(business_id));

drop policy if exists "Privileged users update inventory" on public.inventory;
create policy "Privileged users update inventory" on public.inventory
  for all using (
    exists (
      select 1 from public.business_members
      where business_id = inventory.business_id
        and user_id = auth.uid()
        and role in ('OWNER_ADMIN','MANAGER','STOREKEEPER')
        and is_active = true
    )
  );

-- ============================================================
-- STOCK TRANSFERS
-- ============================================================
drop policy if exists "Members read transfers" on public.stock_transfers;
create policy "Members read transfers" on public.stock_transfers
  for select using (is_business_member(business_id));

drop policy if exists "Members create transfers" on public.stock_transfers;
create policy "Members create transfers" on public.stock_transfers
  for insert with check (is_business_member(business_id));

drop policy if exists "Admins update transfers" on public.stock_transfers;
create policy "Admins update transfers" on public.stock_transfers
  for update using (is_admin_or_manager(business_id));

drop policy if exists "Members read transfer items" on public.stock_transfer_items;
create policy "Members read transfer items" on public.stock_transfer_items
  for select using (
    exists (
      select 1 from public.stock_transfers st
      where st.id = transfer_id and is_business_member(st.business_id)
    )
  );

drop policy if exists "Members insert transfer items" on public.stock_transfer_items;
create policy "Members insert transfer items" on public.stock_transfer_items
  for insert with check (
    exists (
      select 1 from public.stock_transfers st
      where st.id = transfer_id and is_business_member(st.business_id)
    )
  );

-- ============================================================
-- CUSTOMERS
-- ============================================================
drop policy if exists "Members read customers" on public.customers;
create policy "Members read customers" on public.customers
  for select using (is_business_member(business_id));

drop policy if exists "Members manage customers" on public.customers;
create policy "Members manage customers" on public.customers
  for all using (is_business_member(business_id));

-- ============================================================
-- RECEIPTS (public verify policy uses RPC — see migration 003)
-- ============================================================
drop policy if exists "Members read receipts" on public.receipts;
create policy "Members read receipts" on public.receipts
  for select using (is_business_member(business_id));

drop policy if exists "Members insert receipts" on public.receipts;
create policy "Members insert receipts" on public.receipts
  for insert with check (is_business_member(business_id));

drop policy if exists "Admins void receipts" on public.receipts;
create policy "Admins void receipts" on public.receipts
  for update using (is_admin_or_manager(business_id));

-- NO DELETE policy on receipts — ever.

drop policy if exists "Members read receipt items" on public.receipt_items;
create policy "Members read receipt items" on public.receipt_items
  for select using (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id and is_business_member(r.business_id)
    )
  );

drop policy if exists "Members insert receipt items" on public.receipt_items;
create policy "Members insert receipt items" on public.receipt_items
  for insert with check (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id and is_business_member(r.business_id)
    )
  );

-- ============================================================
-- M-PESA
-- ============================================================
drop policy if exists "Members read mpesa" on public.mpesa_transactions;
create policy "Members read mpesa" on public.mpesa_transactions
  for select using (is_business_member(business_id));

drop policy if exists "Members insert mpesa" on public.mpesa_transactions;
create policy "Members insert mpesa" on public.mpesa_transactions
  for insert with check (is_business_member(business_id));

drop policy if exists "Members read till reconciliations" on public.till_reconciliations;
create policy "Members read till reconciliations" on public.till_reconciliations
  for select using (is_business_member(business_id));

drop policy if exists "Agents manage till reconciliations" on public.till_reconciliations;
create policy "Agents manage till reconciliations" on public.till_reconciliations
  for all using (is_business_member(business_id));

-- ============================================================
-- SUPPLIERS & EXPENSES
-- ============================================================
drop policy if exists "Members read suppliers" on public.suppliers;
create policy "Members read suppliers" on public.suppliers
  for select using (is_business_member(business_id));

drop policy if exists "Members manage suppliers" on public.suppliers;
create policy "Members manage suppliers" on public.suppliers
  for all using (is_business_member(business_id));

drop policy if exists "Members read expenses" on public.expenses;
create policy "Members read expenses" on public.expenses
  for select using (is_business_member(business_id));

drop policy if exists "Members insert expenses" on public.expenses;
create policy "Members insert expenses" on public.expenses
  for insert with check (is_business_member(business_id));

drop policy if exists "Admins manage expenses" on public.expenses;
create policy "Admins manage expenses" on public.expenses
  for all using (is_admin_or_manager(business_id));

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
drop policy if exists "Members read notifications" on public.notifications;
create policy "Members read notifications" on public.notifications
  for select using (is_business_member(business_id));

drop policy if exists "Members update notifications" on public.notifications;
create policy "Members update notifications" on public.notifications
  for update using (is_business_member(business_id));

-- ============================================================
-- AUDIT LOGS
-- ============================================================
drop policy if exists "Members read audit logs" on public.audit_logs;
create policy "Members read audit logs" on public.audit_logs
  for select using (is_business_member(business_id));

drop policy if exists "System insert audit logs" on public.audit_logs;
create policy "System insert audit logs" on public.audit_logs
  for insert with check (is_business_member(business_id));
