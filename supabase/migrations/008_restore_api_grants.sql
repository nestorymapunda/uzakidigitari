-- The database dump was restored without privileges (--no-privileges).
-- PostgREST then returns 42501 permission denied before RLS is evaluated.
-- These grants match Supabase's default Data API privileges. RLS still
-- decides which rows each user can see.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public
  to anon, authenticated, service_role;

grant usage, select on all sequences in schema public
  to anon, authenticated, service_role;

grant execute on all functions in schema public
  to anon, authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables
  to anon, authenticated, service_role;

alter default privileges in schema public
  grant usage, select on sequences
  to anon, authenticated, service_role;

alter default privileges in schema public
  grant execute on functions
  to anon, authenticated, service_role;

-- Receipt verification is done by fn_verify_receipt (security definer).
-- These policies exposed every business, branch, and receipt to the public API.
drop policy if exists "Public read businesses for verify" on public.businesses;
drop policy if exists "Public read branches for verify" on public.branches;
drop policy if exists "Public read receipt items for verify" on public.receipt_items;
drop policy if exists "Public verify receipt by token" on public.receipts;
