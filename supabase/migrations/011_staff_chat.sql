create table if not exists public.staff_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  recipient_id uuid not null references auth.users(id),
  body text not null check (char_length(btrim(body)) > 0),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index if not exists idx_staff_messages_business on public.staff_messages(business_id, created_at);
create index if not exists idx_staff_messages_pair on public.staff_messages(sender_id, recipient_id);

create table if not exists public.staff_message_hides (
  message_id uuid not null references public.staff_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.staff_messages enable row level security;
alter table public.staff_message_hides enable row level security;

drop policy if exists "Participants read staff messages" on public.staff_messages;
create policy "Participants read staff messages" on public.staff_messages
  for select to authenticated using (
    public.is_business_member(business_id)
    and (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  );

drop policy if exists "Members send staff messages" on public.staff_messages;
create policy "Members send staff messages" on public.staff_messages
  for insert to authenticated with check (
    public.is_business_member(business_id)
    and sender_id = (select auth.uid())
    and recipient_id <> (select auth.uid())
    and exists (
      select 1 from public.business_members bm
      where bm.business_id = staff_messages.business_id
        and bm.user_id = staff_messages.recipient_id
        and bm.is_active = true
    )
  );

drop policy if exists "Users hide their messages" on public.staff_message_hides;
create policy "Users hide their messages" on public.staff_message_hides
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.staff_messages m
      where m.id = message_id
        and (m.sender_id = (select auth.uid()) or m.recipient_id = (select auth.uid()))
    )
  );

drop policy if exists "Users read their hides" on public.staff_message_hides;
create policy "Users read their hides" on public.staff_message_hides
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Members delete notifications" on public.notifications;
create policy "Members delete notifications" on public.notifications
  for delete to authenticated using (public.is_business_member(business_id));

revoke all on public.staff_messages from anon, authenticated;
revoke all on public.staff_message_hides from anon, authenticated;
grant select, insert on public.staff_messages to authenticated;
grant select, insert on public.staff_message_hides to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.staff_messages;
exception
  when duplicate_object then null;
end $$;
