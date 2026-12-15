alter table public.staff_messages
  add column if not exists reply_to_id uuid references public.staff_messages(id) on delete set null;

drop policy if exists "Members send staff messages" on public.staff_messages;
create policy "Members send staff messages" on public.staff_messages
  for insert to authenticated with check (
    public.is_business_member(business_id)
    and sender_id = (select auth.uid())
    and recipient_id is null
    and (
      reply_to_id is null
      or exists (
        select 1 from public.staff_messages parent
        where parent.id = staff_messages.reply_to_id
          and parent.business_id = staff_messages.business_id
      )
    )
  );
