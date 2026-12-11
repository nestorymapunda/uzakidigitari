-- Resolve an employee login from the username alone.
create or replace function public.fn_resolve_employee_email(
  p_username text,
  p_business_identifier text default ''
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  if p_business_identifier is not null and length(trim(p_business_identifier)) = 8 then
    return lower(trim(p_username)) || '__' || lower(trim(p_business_identifier)) || '@employee.uzakidigitali.internal';
  end if;

  select lower(trim(p_username)) || '__' || substring(bm.business_id::text, 1, 8) || '@employee.uzakidigitali.internal'
    into v_email
  from public.business_members bm
  where lower(bm.username) = lower(trim(p_username))
    and bm.is_active = true
  order by bm.created_at desc
  limit 1;

  return v_email;
end;
$$;

grant execute on function public.fn_resolve_employee_email(text, text) to anon, authenticated;
