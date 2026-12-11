# UZA KIDIGITALI — Full-Stack Build Prompt
### Master Engineering Specification for Building the Production SaaS Platform

| | |
|---|---|
| **Purpose** | A single, ready-to-execute prompt/spec an engineering team (or an AI coding agent) can use to build UZA KIDIGITALI end-to-end, from the PRD's frontend prototype to a real multi-tenant production system. |
| **Source PRD** | `UZA_KIDIGITALI_PRD.md` v1.0, 14 Septemba 2026 (Kiswahili) |
| **Prepared by** | Solutions architecture pass, informed by competitive research on global & African POS/business-management platforms |
| **Stack** | React (web) + Supabase (Postgres/Auth/Storage/Edge Functions) — per `fullstack-blueprint`. No native mobile app in V1 (PRD explicitly scopes this out); the web app must be fully responsive. |
| **Output language of the product** | Kiswahili (business Swahili), throughout the UI — this is a hard product requirement, not a translation layer bolted on later. |

---

## PART A — Why This Document Exists

The PRD describes a *prototype* (`BiasharaPro.jsx`) that is frontend-only, using in-memory React state. This document is the bridge from that prototype to a real, sellable, multi-tenant SaaS: real database, real auth, real RLS-based tenant isolation, real receipt/PDF/QR generation, and a design system worthy of a paid product. It also folds in lessons from how comparable products in the market solve the same problems, so UZA KIDIGITALI isn't just "a POS" but a defensible, differentiated product for the Tanzanian SME market.

---

## PART B — Competitive Research: How Similar Products Solve This Elsewhere

Before specifying the build, it's worth being explicit about what "the same task" looks like elsewhere, because the differentiation strategy depends on it.

### B1. Global multi-location POS/inventory platforms

**Loyverse** (used heavily by small retail/F&B chains worldwide, including East Africa) is the closest global analogue to UZA KIDIGITALI's core loop. It lets an owner run multiple stores from one account, track stock, staff performance and sales centrally, and it deliberately keeps hardware requirements low (any Android phone/tablet can be a terminal) — a good fit for the "cheap Android phone" assumption (A2) already in the PRD. Its inventory module is consistently cited by real users as the single most valuable feature, especially for multi-outlet food/retail businesses managing several branches at once. Its weak spot, repeatedly mentioned by reviewers, is limited handling of item variants/modifiers — a reminder that UZA KIDIGITALI's product model should be planned with variants (sizes, flavors, packaging units) in mind even if V1 ships without them, so schema changes aren't needed later.

**Vend/Lightspeed Retail, Square, Shopify POS, Odoo POS/ERPNext** occupy the same category: centralized multi-location inventory, role-based staff access, and receipting, but none of them are built around East African mobile-money flows (M-Pesa/Tigo Pesa/Airtel Money) or Kiswahili-first UX — this is the market gap UZA KIDIGITALI is targeting.

### B2. African SME "business management" apps (the closer competitive set)

**Kippa** (Nigeria) started as a bookkeeping/inventory app for informal SMEs and grew into a broader financial platform (payments, invoicing, business registration) once it proved the core bookkeeping loop. It is instructive for UZA KIDIGITALI's roadmap: ship the bookkeeping/inventory/receipt core first (V1), layer payments and richer financial services once trust and daily usage are established (V2+), which matches the PRD's own phased plan (§11).

**Bumpa** (Nigeria) is relevant specifically for its POS-and-inventory sync model: a sale recorded in-store instantly updates central inventory, and the same POS supports multiple payment types (cash, transfer, card terminal, USSD, QR) recorded against one sale — directly analogous to UZA KIDIGITALI's Cash/M-Pesa/Deni split on a single receipt (§6.7, AC1–AC4). Bumpa also lets an owner manage multiple physical stores from one mobile device, reinforcing that "switch branch in ≤2 taps" (PRD G4) is a competitive table-stakes requirement, not a nice-to-have.

### B3. Mobile-money integration reality (grounds the M-Pesa module's roadmap)

Vodacom Tanzania's M-Pesa Daraja-style API has been open to third-party developers since 2020, exposing C2B, B2C, B2B, transaction-status, account-balance and "Lipa Namba" (STK-push-equivalent) style services over REST rather than the older SOAP/VPN-only G2 API. This confirms the PRD's own technical assessment (§9, §12/R2): direct integration is *feasible* but requires a formal developer/business registration and approval process with Vodacom, which is exactly why the PRD correctly scopes V1 as "UI + data model ready for integration" and defers the live connection to V2. The build should therefore treat the M-Pesa module's data layer (`mpesa_transactions`, `till_reconciliations`) as an **abstraction that a real Daraja/B2C/C2B adapter can be swapped into later without any schema migration** — this is a concrete architectural requirement, not just a scope note.

### B4. What this means for UZA KIDIGITALI's differentiation

1. **Kiswahili-native UX**, not a translated English POS — this is the single clearest whitespace versus Loyverse/Square/Vend/Odoo in this market.
2. **One receipt, three payment rails** (Cash / M-Pesa / Deni) reconciled into one financial picture — closer to Bumpa's model than to a pure Western POS.
3. **Explicit, auditable inter-branch stock transfer workflow** (PENDING → IN TRANSIT → RECEIVED, with variance capture) — none of the researched competitors advertise this level of transfer-specific audit rigor; it should be treated as UZA KIDIGITALI's signature feature and marketed as such.
4. **Multi-business, not just multi-branch** — an owner with unrelated businesses (e.g., a shop and an M-Pesa kiosk) managed from one login is a step beyond most single-business POS tools.
5. **Verifiable digital receipts** (public QR verification page, no customer account needed) directly answers the "fake/edited receipts" trust problem named in the PRD's Problem Statement — this is a strong, demonstrable trust feature to lead marketing with.

---

## PART C — Product Scope Recap (from the PRD, structured for engineering)

### C1. Tenancy model
- `businesses` (tenant root) → `branches` (1..N per business) → everything else scoped by `business_id` + `branch_id`.
- A single authenticated user (`auth.users`) can own/belong to multiple `businesses` via a membership table — this is **not** simple single-tenant-per-user; the switcher (§6.2) requires a many-to-many `business_id ↔ user_id` relationship with a role per membership.
- Hard isolation requirement: no query, view, or API response may ever cross `business_id` boundaries. This must be enforced at the database layer (RLS), not just in application code.

### C2. Modules to build (V1 production scope, per PRD §5.1 and §6)
1. Auth & Onboarding (register → create first business → create first branch → dashboard)
2. Multi-Business Switcher
3. Branch Management
4. Dashboard (per-business and per-branch KPIs)
5. Products & Inventory (with 🟢🟡🔴 stock-level status)
6. Stock Transfers (4-state workflow + variance handling)
7. POS / Receipt Module (the largest module — see Part D)
8. Public Receipt Verification page (no login required)
9. M-Pesa Module (transactions + daily till reconciliation)
10. Customers (CRM-lite: debt/`anayodaiwa`, purchase history)
11. Suppliers (amounts owed to suppliers)
12. Expenses
13. Employees & Roles (RBAC)
14. Reports (9 report types, all printable)
15. Notifications
16. Audit Log (general, beyond just receipts)
17. Settings

### C3. Explicitly out of scope for V1 (do not build, do not fake)
- Live Vodacom/Airtel/Tigo API calls — build the data model and UI only; never claim a live connection in copy or UI badges.
- In-app subscription billing engine — build the `subscription_plans`/`business_subscriptions` tables and gating logic, but no payment collection flow yet.
- AI forecasting.
- True offline-first behavior.
- Native iOS/Android apps — responsive web only.

---

## PART D — Data Model (PostgreSQL / Supabase)

This follows the `fullstack-blueprint` schema pattern: UUID PKs, `created_at`/`updated_at`, RLS on every table, `business_id`/`branch_id` scoping columns, CHECK constraints on enum-like fields, and an append-only audit log — extended here to the whole system, not just receipts (closing the gap flagged in PRD §6.12).

```sql
-- ============================================================
-- CORE TENANCY
-- ============================================================
create table public.businesses (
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

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  location text,
  manager_id uuid references auth.users(id),
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Many-to-many: a person can belong to several businesses with a role per membership
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id) on delete set null,
  user_id uuid not null references auth.users(id),
  role text not null check (role in (
    'OWNER_ADMIN','MANAGER','CASHIER','STOREKEEPER','MPESA_AGENT'
  )),
  pin_hash text,           -- for quick POS-terminal PIN login
  is_active boolean default true,
  created_at timestamptz default now(),
  unique(business_id, user_id)
);

-- ============================================================
-- PRODUCTS & INVENTORY
-- ============================================================
create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  sku text,
  unit text not null,                 -- kipimo: pcs, kg, lita, n.k.
  cost_price numeric(14,2) not null,
  sale_price numeric(14,2) not null,
  reorder_level numeric(14,2) default 0,
  category text,
  is_active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(business_id, sku)
);

create table public.inventory (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  quantity_on_hand numeric(14,2) not null default 0,
  updated_at timestamptz default now(),
  unique(branch_id, product_id)
);

-- ============================================================
-- STOCK TRANSFERS (PENDING -> APPROVED -> IN_TRANSIT -> RECEIVED)
-- ============================================================
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  from_branch_id uuid not null references branches(id),
  to_branch_id uuid not null references branches(id),
  status text not null default 'PENDING'
    check (status in ('PENDING','APPROVED','IN_TRANSIT','RECEIVED','REJECTED')),
  reason text not null,
  requested_by uuid not null references auth.users(id),
  approved_by uuid references auth.users(id),
  received_by uuid references auth.users(id),
  variance_reason text,               -- required if received qty != sent qty
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references stock_transfers(id) on delete cascade,
  product_id uuid not null references products(id),
  quantity_sent numeric(14,2) not null,
  quantity_received numeric(14,2)      -- null until received
);
-- BUSINESS RULE (enforce in a trigger/RPC, not just app code):
-- inventory at from_branch only decrements when status -> IN_TRANSIT
-- inventory at to_branch only increments when status -> RECEIVED

-- ============================================================
-- RECEIPTS (POS) — see Receipt_Module_Backend_Spec.md for full detail;
-- baseline schema below so this file is self-sufficient.
-- ============================================================
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id),
  receipt_number text not null,        -- unique per business, sequential/human-readable
  verify_token text not null unique,   -- opaque token used in public QR URL
  served_by uuid not null references auth.users(id),
  customer_id uuid references customers(id),
  subtotal numeric(14,2) not null,
  discount numeric(14,2) default 0,
  total numeric(14,2) not null,
  payment_method text not null check (payment_method in ('CASH','MPESA','DENI','MCHANGANYIKO')),
  mpesa_reference text,
  status text not null default 'COMPLETED' check (status in ('COMPLETED','VOIDED')),
  voided_by uuid references auth.users(id),
  voided_reason text,
  voided_at timestamptz,
  created_at timestamptz default now(),
  unique(business_id, receipt_number)
);

create table public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references receipts(id) on delete cascade,
  product_id uuid not null references products(id),
  quantity numeric(14,2) not null,
  unit_price numeric(14,2) not null,
  line_total numeric(14,2) not null
);

-- ============================================================
-- M-PESA MODULE (data model ready for real Daraja integration later)
-- ============================================================
create table public.mpesa_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id),
  direction text not null check (direction in ('DEPOSIT','WITHDRAWAL')),
  amount numeric(14,2) not null,
  customer_phone text,
  reference text,
  handled_by uuid not null references auth.users(id),
  created_at timestamptz default now()
);

create table public.till_reconciliations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id),
  reconciled_by uuid not null references auth.users(id),
  business_date date not null,
  cash numeric(14,2) not null,
  float numeric(14,2) not null,
  vouchers numeric(14,2) default 0,
  other numeric(14,2) default 0,
  till_total numeric(14,2) generated always as (cash+float+vouchers+other) stored,
  commission numeric(14,2) not null,
  created_at timestamptz default now(),
  unique(branch_id, business_date)
);

-- ============================================================
-- CRM / SUPPLIERS / EXPENSES
-- ============================================================
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  outstanding_debt numeric(14,2) not null default 0,
  last_purchase_at timestamptz,
  created_at timestamptz default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  amount_owed numeric(14,2) not null default 0,
  created_at timestamptz default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id),
  category text not null,
  amount numeric(14,2) not null,
  payment_method text not null check (payment_method in ('CASH','MPESA','BENKI')),
  recorded_by uuid not null references auth.users(id),
  expense_date date not null default current_date,
  created_at timestamptz default now()
);

-- ============================================================
-- NOTIFICATIONS & GENERAL AUDIT LOG (closes PRD §6.12 gap)
-- ============================================================
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id),
  type text not null check (type in ('LOW_STOCK','TRANSFER_PENDING','TRANSFER_RECEIVED','LARGE_SALE')),
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid references auth.users(id),
  action text not null,          -- e.g. 'SALE_CREATED','RECEIPT_VOIDED','TRANSFER_APPROVED','PRICE_CHANGED'
  table_name text,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz default now()
);
```

### D1. RLS pattern (apply to every table above)

```sql
alter table public.businesses enable row level security;
alter table public.branches enable row level security;
-- ... (repeat ENABLE for every table)

-- Helper: is this user a member of this business?
create or replace function public.is_business_member(target_business_id uuid)
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and is_active = true
  );
$$;

create policy "members read own business data"
  on public.products for select
  using (is_business_member(business_id));

create policy "members write scoped by role"
  on public.products for insert
  with check (
    is_business_member(business_id)
    and exists (
      select 1 from business_members
      where business_id = products.business_id
        and user_id = auth.uid()
        and role in ('OWNER_ADMIN','MANAGER','STOREKEEPER')
    )
  );

-- Public, unauthenticated policy for receipt verification ONLY:
create policy "anyone can verify a receipt by token"
  on public.receipts for select
  using (true);  -- restrict actual columns returned via a dedicated verify RPC/view, not raw table access
```

**Critical security rule:** the public verification page must never query `receipts` directly with full column access. Expose a `verify_receipt(token text)` RPC (SECURITY DEFINER) that returns only the fields needed to prove authenticity (business name, branch, date, total, status) — never customer phone numbers, employee IDs, or internal UUIDs.

### D2. Business-logic triggers/RPCs to implement (not just CRUD)
- `fn_apply_sale(receipt payload)` — atomic RPC: inserts receipt + receipt_items, decrements inventory, updates customer debt if `DENI`, inserts mpesa_transaction if `MPESA`, writes audit_log — all in one transaction so a POS checkout is genuinely atomic and completes in <1s (PRD §8 performance target).
- `fn_advance_transfer_status(transfer_id, new_status, ...)` — enforces the stock-movement-only-at-IN_TRANSIT/RECEIVED rule server-side, not in the client.
- `fn_void_receipt(receipt_id, reason)` — sets status VOIDED, never deletes, writes audit_log, excludes it from sales/profit aggregates but keeps it counted in a "voided count" for transparency (PRD §6.11 AC3).
- Trigger to auto-recompute product stock-level badge (🟢🟡🔴) whenever `inventory.quantity_on_hand` changes, comparing to `products.reorder_level`.

---

## PART E — API / Service Layer

Following the blueprint's "one service file per domain, max ~200 lines" rule. Suggested `src/features/*/services/` split:

| Service file | Responsibility |
|---|---|
| `authService.ts` | signup, login, session, password reset, PIN login for POS terminals |
| `businessService.ts` | create/switch/list businesses, membership management |
| `branchService.ts` | CRUD branches, branch KPIs |
| `productService.ts` | CRUD products, stock-level computation |
| `inventoryService.ts` | read stock per branch, stock valuation |
| `transferService.ts` | create/approve/ship/receive transfers, variance capture |
| `posService.ts` | cart state, checkout (`fn_apply_sale`), receipt generation |
| `receiptService.ts` | fetch/print/PDF/WhatsApp/email/void/re-verify a receipt |
| `verifyService.ts` | public, unauthenticated — calls `verify_receipt` RPC only |
| `mpesaService.ts` | deposit/withdraw entries, daily till reconciliation |
| `customerService.ts` / `supplierService.ts` / `expenseService.ts` | respective CRM/ledger modules |
| `employeeService.ts` | invite/register staff, assign role + branch + PIN |
| `reportService.ts` | the 9 report queries (all business/branch-scoped, printable) |
| `notificationService.ts` | list/mark-read, generation triggers |
| `auditService.ts` | write-only helper used by other services, read-only admin view |

Each read-heavy service should be wrapped with the blueprint's `TTLCache` pattern (categories/branches: 30 min; dashboard KPIs: not cached or very short TTL given the "<5s time-to-insight" goal; inventory/cart: no cache, always live).

---

## PART F — Screen Inventory & Navigation

Directly from PRD Appendix B, organized into build order:

**Public (no auth):** Splash/Onboarding, Login, Register, Verify Receipt (`/r/:token`)

**Authenticated shell — sidebar (desktop ≥1024px) / bottom-nav (mobile):**
Dashibodi · Biashara Zangu (switcher) · Matawi · Bidhaa (+ Add) · Stock/Inventory · Uhamisho (list/create/detail) · POS · Risiti (create/detail/void) · M-Pesa (dashboard/hesabu ya siku) · Wateja · Wauzaji · Matumizi · Wafanyakazi (list/add) · Ripoti (+ per-report modal) · Arifa · Mipangilio

Bottom nav (mobile, max 5 items per blueprint rule): **Dashibodi · POS · Bidhaa · Uhamisho · Zaidi** (Zaidi/"More" opens a sheet with the remaining items).

Role-based nav visibility must follow the PRD §10 permissions table exactly (e.g., CASHIER never sees Ripoti za Kifedha or Wafanyakazi; MPESA_AGENT only sees POS/M-Pesa-relevant screens).

---

## PART G — Design System Direction

Per `fullstack-blueprint` §6: pick one bold, intentional direction rather than a generic admin-dashboard look. For a Tanzanian retail/SME audience using budget Android phones on 3G/4G, recommend:

- **Aesthetic:** clean, high-contrast, "confident local fintech" — closer to how well-designed East African fintech apps look than to a generic English-language SaaS dashboard. Avoid anything that reads as a stock admin template.
- **Typography:** two distinctive fonts (heading + body) from the approved list (e.g., Space Grotesk or Sora for headings, Plus Jakarta Sans for body) — never Inter/Roboto/Arial. Must render Kiswahili diacritics/characters cleanly.
- **Color:** one dominant brand color + one sharp accent, solid/flat only (no gradients, no emoji anywhere — SVG icons only, per blueprint rule).
- **Status colors:** 🟢🟡🔴 in the PRD must become real colored badges/dots with text labels too (never color alone), per accessibility Priority 1.
- **Performance-first UI:** skeleton loaders (not spinners), lazy-loaded routes, virtualized product lists for shops with large catalogs, debounced product search (300ms) — all mandatory given the "dashboard in 2–3s on 3G/4G" NFR (PRD §8).
- **POS screen specifically:** must be optimized for speed-of-checkout — large tap targets (≥48dp), minimal steps from "add to cart" to "print/WhatsApp receipt" (PRD's own Cashier user story demands 2-step WhatsApp send).

---

## PART H — Security Checklist (map PRD §8 "Usalama" to blueprint's OWASP list)

- [ ] RLS enabled and tested on **every** table above, including negative tests (User from Business A must get zero rows querying Business B's data)
- [ ] `verify_receipt` RPC never leaks customer/employee PII
- [ ] Receipts are never hard-deleted anywhere in the stack — enforce via RLS (`DELETE` policy absent/false) not just app logic
- [ ] Role permission matrix (PRD §10) enforced server-side via RLS + RPC checks, not just hidden UI buttons
- [ ] PIN-based POS login (fast cashier switching) must still map to a real `auth.uid()` session — never a shared/anonymous login
- [ ] Rate limiting on auth endpoints (5 req/15min) and on the public verify-receipt endpoint (prevent token brute-forcing)
- [ ] `verify_token` generated with a cryptographically random source, sufficiently long to resist guessing
- [ ] All monetary fields `numeric`, never `float`, to avoid rounding drift in receipts/reports
- [ ] Full OWASP Top 10 checklist from the blueprint (§8) applied at code review time

---

## PART I — Non-Functional Targets (carry over from PRD §8, made testable)

| Requirement | Target | How to verify |
|---|---|---|
| Time-to-insight on dashboard | <5s open-to-understood | Manual timing test on a mid-range Android device, 3G throttled |
| POS checkout write | <1s to persist | Load-test `fn_apply_sale` RPC directly |
| Business switch | ≤2 taps, <2s | UI flow test |
| Dashboard load | 2–3s on 3G/4G | Lighthouse mobile throttled run |
| Uptime | 99.5% | Supabase/hosting monitoring + status page |
| Schema scalability | New tenant = zero schema change | Provision 1,000 synthetic businesses in a load test, confirm no migration needed |

---

## PART J — Delivery Plan (maps PRD §11 to engineering milestones)

1. **Milestone 1 — Foundations:** Supabase project, full schema + RLS above, Auth (email/phone), onboarding flow (splash → register → business+branch setup, PRD §6.1 currently 🔜), design system tokens, app shell/router with auth guards.
2. **Milestone 2 — Core operational loop:** Products/Inventory, Stock Transfers (with variance + atomic stock-movement RPC), Dashboard, Branch management, Multi-business switcher.
3. **Milestone 3 — Money-in loop:** POS + Receipt module (atomic `fn_apply_sale`, PDF via server-side Puppeteer/Playwright, QR generation with `verify_token`, public verify page, VOID flow, WhatsApp Business Cloud API + SendGrid/SES delivery), M-Pesa module + till reconciliation.
4. **Milestone 4 — Back office:** Customers, Suppliers, Expenses, Employees/RBAC, general Audit Log page (closes §6.12 gap), all 9 Reports with print.
5. **Milestone 5 — Polish & hardening:** Notifications, full RLS negative-testing, performance pass against Part I targets, accessibility pass (Priority 1–5 checklist), subscription-plan gating scaffolding (no billing yet).
6. **V1.1/V2 (post-launch, per PRD §11):** real WhatsApp/email delivery hardening, PDF caching, live Daraja/Airtel/Tigo integration behind the abstraction built in D2, billing automation, PWA offline mode for POS.

---

## PART K — The Actual Build Prompt (copy-paste block for an engineering agent)

> Build **UZA KIDIGITALI**, a Kiswahili-language, multi-tenant business-management SaaS for Tanzanian SME retailers, using **React + TypeScript (Vite)** on the frontend and **Supabase (Postgres, Auth, Storage, Edge Functions)** on the backend, following the project structure, RLS patterns, caching rules, error-handling rules, and premium-aesthetic design rules defined in the `fullstack-blueprint` skill.
>
> Implement the full data model in **Part D** of this document verbatim (adding indexes on `business_id`, `branch_id`, and `created_at` on every table), with RLS enabled on every table per **Part D1**, and the atomic business-logic RPCs in **Part D2**.
>
> Build every module in **Part C2**, respecting the acceptance criteria embedded in `UZA_KIDIGITALI_PRD.md` §6.1–§6.12 exactly — in particular: the four-state stock transfer workflow with variance capture (§6.6), the atomic POS checkout that updates stock/CRM/M-Pesa in one transaction (§6.7), the VOID-not-delete receipt rule (§6.7 AC5), and the exact role-permission matrix (§10).
>
> All UI copy, labels, error messages, and notifications must be in professional, everyday business Kiswahili, using the vocabulary in PRD Appendix A. Do not partially translate — no mixed English/Swahili UI.
>
> Do not implement or simulate a live connection to Vodacom M-Pesa/Airtel Money/Tigo Pesa — build only the data model and UI described in **Part D** and **Part B3**, ready for a future adapter, and never present the M-Pesa module as "connected" in the UI.
>
> Follow the design direction in **Part G**: one bold aesthetic, two curated fonts, solid colors only, no gradients, no emoji, SVG icons only, sidebar desktop / bottom-nav mobile (max 5 items + "Zaidi" overflow), skeleton loaders, and full WCAG AA contrast in both light and dark mode.
>
> Meet every non-functional target in **Part I**, and pass the full security checklist in **Part H** — including verified negative RLS tests proving cross-tenant data isolation — before considering any milestone in **Part J** complete.
>
> Deliver in the milestone order defined in **Part J**, and do not begin Milestone 3 (money-in loop) until Milestone 1 and 2's RLS isolation tests pass.

---

*End of build prompt. Companion documents referenced throughout: `UZA_KIDIGITALI_PRD.md` (source PRD, Kiswahili) and `Receipt_Module_Backend_Spec.md` (referenced by the PRD for full receipt-module DDL/API detail — not included in this upload; Part D's receipt schema above is a self-sufficient baseline until that spec is supplied).*
