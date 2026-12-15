create or replace function public.fn_delete_audit_logs_for_date(
  p_business_id uuid,
  p_date date
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.uid() is null or not public.is_business_admin(p_business_id) then
    raise exception 'Mmiliki pekee anaweza kufuta rekodi za ukaguzi';
  end if;

  delete from public.audit_logs
  where business_id = p_business_id
    and (created_at at time zone 'Africa/Dar_es_Salaam')::date = p_date;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.fn_delete_audit_logs_for_date(uuid, date) from public;
grant execute on function public.fn_delete_audit_logs_for_date(uuid, date) to authenticated;

create table if not exists public.owner_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  note_date date not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  is_hidden boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_owner_notes_business_date
  on public.owner_notes (business_id, note_date desc, created_at desc);

alter table public.owner_notes enable row level security;

drop policy if exists "Owner reads notes" on public.owner_notes;
create policy "Owner reads notes" on public.owner_notes
  for select to authenticated
  using (public.is_business_admin(business_id));

drop policy if exists "Owner inserts notes" on public.owner_notes;
create policy "Owner inserts notes" on public.owner_notes
  for insert to authenticated
  with check (
    public.is_business_admin(business_id)
    and created_by = (select auth.uid())
  );

drop policy if exists "Owner updates notes" on public.owner_notes;
create policy "Owner updates notes" on public.owner_notes
  for update to authenticated
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "Owner deletes notes" on public.owner_notes;
create policy "Owner deletes notes" on public.owner_notes
  for delete to authenticated
  using (public.is_business_admin(business_id));

revoke all on public.owner_notes from anon, authenticated;
grant select, insert, update, delete on public.owner_notes to authenticated;
