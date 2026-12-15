create or replace function public.fn_delete_audit_logs_for_range(
  p_business_id uuid,
  p_from date,
  p_to date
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

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Chagua muda sahihi: tarehe ya kuanzia hadi tarehe ya mwisho';
  end if;

  delete from public.audit_logs
  where business_id = p_business_id
    and (created_at at time zone 'Africa/Dar_es_Salaam')::date between p_from and p_to;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.fn_delete_audit_logs_for_range(uuid, date, date) from public;
grant execute on function public.fn_delete_audit_logs_for_range(uuid, date, date) to authenticated;
