-- ============================================================
-- UZA KIDIGITALI — Migration 001: Core Schema
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- EXTENSIONS
create extension if not exists "pgcrypto";

-- ============================================================
-- CORE TENANCY
-- ============================================================
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  business_type text not null check (business_type in (
    'bidhaa_mbalimbali','vinywaji','mpesa','huduma','vitu_vingine','nyingine'
  )),
  owner_id uuid not null references auth.users(id),
  currency text not null default 'TZS',
  logo_url text,
  address text,
  phone text,
  subscription_plan text not null default 'FREE'
    check (subscription_plan in ('FREE','BASIC','PRO','BUSINESS')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_businesses_owner on public.businesses(owner_id);
create index if not exists idx_businesses_created on public.businesses(created_at);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  location text,
  manager_id uuid references auth.users(id),
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_branches_business on public.branches(business_id);
create index if not exists idx_branches_created on public.branches(created_at);

create table if not exists public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  user_id uuid not null references auth.users(id),
  role text not null check (role in (
    'OWNER_ADMIN','MANAGER','CASHIER','STOREKEEPER','MPESA_AGENT'
  )),
  pin_hash text,
  is_active boolean default true,
  created_at timestamptz default now(),
  unique(business_id, user_id)
);
create index if not exists idx_members_business on public.business_members(business_id);
create index if not exists idx_members_user on public.business_members(user_id);

-- ============================================================
-- PRODUCTS & INVENTORY
-- ============================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  sku text,
  unit text not null default 'kipande',
  cost_price numeric(14,2) not null default 0,
  sale_price numeric(14,2) not null default 0,
  reorder_level numeric(14,2) default 0,
  category text,
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(business_id, sku)
);
create index if not exists idx_products_business on public.products(business_id);
create index if not exists idx_products_name on public.products(business_id, name);

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity_on_hand numeric(14,2) not null default 0,
  updated_at timestamptz default now(),
  unique(branch_id, product_id)
);
create index if not exists idx_inventory_branch on public.inventory(branch_id);
create index if not exists idx_inventory_business on public.inventory(business_id);

-- ============================================================
-- STOCK TRANSFERS
-- ============================================================
create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  from_branch_id uuid not null references public.branches(id),
  to_branch_id uuid not null references public.branches(id),
  status text not null default 'PENDING'
    check (status in ('PENDING','APPROVED','IN_TRANSIT','RECEIVED','REJECTED')),
  reason text not null,
  requested_by uuid not null references auth.users(id),
  approved_by uuid references auth.users(id),
  received_by uuid references auth.users(id),
  variance_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists idx_transfers_business on public.stock_transfers(business_id);
create index if not exists idx_transfers_status on public.stock_transfers(status);

create table if not exists public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity_sent numeric(14,2) not null,
  quantity_received numeric(14,2)
);
create index if not exists idx_transfer_items_transfer on public.stock_transfer_items(transfer_id);

-- ============================================================
-- CUSTOMERS
-- ============================================================
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text,
  outstanding_debt numeric(14,2) not null default 0,
  last_purchase_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists idx_customers_business on public.customers(business_id);

-- ============================================================
-- RECEIPTS (POS)
-- ============================================================
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  receipt_number text not null,
  verify_token text not null unique default replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_'),
  served_by uuid not null references auth.users(id),
  customer_id uuid references public.customers(id),
  subtotal numeric(14,2) not null,
  discount numeric(14,2) default 0,
  total numeric(14,2) not null,
  payment_method text not null check (payment_method in ('CASH','MPESA','DENI','MCHANGANYIKO')),
  cash_amount numeric(14,2) default 0,
  mpesa_amount numeric(14,2) default 0,
  deni_amount numeric(14,2) default 0,
  mpesa_reference text,
  status text not null default 'COMPLETED' check (status in ('COMPLETED','VOIDED')),
  voided_by uuid references auth.users(id),
  voided_reason text,
  voided_at timestamptz,
  created_at timestamptz default now(),
  unique(business_id, receipt_number)
);
create index if not exists idx_receipts_business on public.receipts(business_id);
create index if not exists idx_receipts_branch on public.receipts(branch_id);
create index if not exists idx_receipts_token on public.receipts(verify_token);
create index if not exists idx_receipts_created on public.receipts(created_at);

create table if not exists public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null, -- denormalized for receipt permanence
  unit_price numeric(14,2) not null,
  quantity numeric(14,2) not null,
  line_total numeric(14,2) not null
);
create index if not exists idx_receipt_items_receipt on public.receipt_items(receipt_id);

-- ============================================================
-- M-PESA MODULE
-- ============================================================
create table if not exists public.mpesa_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  direction text not null check (direction in ('DEPOSIT','WITHDRAWAL')),
  amount numeric(14,2) not null,
  customer_phone text,
  reference text,
  handled_by uuid not null references auth.users(id),
  created_at timestamptz default now()
);
create index if not exists idx_mpesa_business on public.mpesa_transactions(business_id);
create index if not exists idx_mpesa_branch on public.mpesa_transactions(branch_id);

create table if not exists public.till_reconciliations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  reconciled_by uuid not null references auth.users(id),
  business_date date not null,
  cash_amount numeric(14,2) not null default 0,
  float_amount numeric(14,2) not null default 0,
  vouchers_amount numeric(14,2) default 0,
  other_amount numeric(14,2) default 0,
  till_total numeric(14,2) generated always as (cash_amount + float_amount + vouchers_amount + other_amount) stored,
  commission numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz default now(),
  unique(branch_id, business_date)
);
create index if not exists idx_till_business on public.till_reconciliations(business_id);
create index if not exists idx_till_branch on public.till_reconciliations(branch_id);

-- ============================================================
-- SUPPLIERS & EXPENSES
-- ============================================================
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text,
  amount_owed numeric(14,2) not null default 0,
  created_at timestamptz default now()
);
create index if not exists idx_suppliers_business on public.suppliers(business_id);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  category text not null,
  description text,
  amount numeric(14,2) not null,
  payment_method text not null check (payment_method in ('CASH','MPESA','BENKI')),
  recorded_by uuid not null references auth.users(id),
  expense_date date not null default current_date,
  created_at timestamptz default now()
);
create index if not exists idx_expenses_business on public.expenses(business_id);
create index if not exists idx_expenses_branch on public.expenses(branch_id);

-- ============================================================
-- NOTIFICATIONS & AUDIT LOG
-- ============================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid references public.branches(id),
  type text not null check (type in ('LOW_STOCK','TRANSFER_PENDING','TRANSFER_RECEIVED','LARGE_SALE')),
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);
create index if not exists idx_notifications_business on public.notifications(business_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references auth.users(id),
  action text not null,
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz default now()
);
create index if not exists idx_audit_business on public.audit_logs(business_id);
create index if not exists idx_audit_created on public.audit_logs(created_at);

-- ============================================================
-- PROFILES (mirrors auth.users for display names)
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  avatar_url text,
  updated_at timestamptz default now()
);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
