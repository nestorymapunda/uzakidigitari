alter table public.staff_messages alter column recipient_id drop not null;

drop policy if exists "Participants read staff messages" on public.staff_messages;
drop policy if exists "Members read staff messages" on public.staff_messages;
create policy "Members read staff messages" on public.staff_messages
  for select to authenticated using (public.is_business_member(business_id));

drop policy if exists "Members send staff messages" on public.staff_messages;
create policy "Members send staff messages" on public.staff_messages
  for insert to authenticated with check (
    public.is_business_member(business_id)
    and sender_id = (select auth.uid())
    and recipient_id is null
  );

drop policy if exists "Users hide their messages" on public.staff_message_hides;
create policy "Users hide their messages" on public.staff_message_hides
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.staff_messages m
      where m.id = message_id
        and public.is_business_member(m.business_id)
    )
  );
