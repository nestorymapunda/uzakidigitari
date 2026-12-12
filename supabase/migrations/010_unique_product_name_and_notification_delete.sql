create unique index if not exists products_active_name_unique
  on public.products (business_id, lower(btrim(name)))
  where is_active = true;

drop policy if exists "Members delete notifications" on public.notifications;
create policy "Members delete notifications" on public.notifications
  for delete using (is_business_member(business_id));
