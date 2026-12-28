-- Owners sign in without the employee login function, so their last visit was never stored.

create or replace function public.fn_record_login()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Ingia kwanza';
  end if;

  update public.business_members
  set last_login_at = now()
  where user_id = auth.uid()
    and is_active = true;

  return jsonb_build_object('success', true);
end;
$$;

grant execute on function public.fn_record_login() to authenticated;

update public.business_members bm
set last_login_at = u.last_sign_in_at
from auth.users u
where bm.user_id = u.id
  and bm.last_login_at is null
  and u.last_sign_in_at is not null;
