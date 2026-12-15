alter table public.expenses alter column recorded_by drop not null;
alter table public.mpesa_transactions alter column handled_by drop not null;
alter table public.receipts alter column served_by drop not null;
alter table public.stock_transfers alter column requested_by drop not null;
alter table public.till_reconciliations alter column reconciled_by drop not null;

create or replace function public.fn_delete_employee(p_member_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_member public.business_members%rowtype;
  v_name text;
begin
  select * into v_member from public.business_members where id = p_member_id;
  if not found then
    raise exception 'Mfanyakazi haonekani';
  end if;

  if not public.is_business_admin(v_member.business_id) then
    raise exception 'Huna ruhusa ya kumwondoa mfanyakazi';
  end if;

  if v_member.role = 'OWNER_ADMIN' then
    raise exception 'Mmiliki hawezi kuondolewa';
  end if;

  select coalesce(nullif(btrim(full_name), ''), v_member.username, 'Mfanyakazi')
    into v_name
  from public.profiles
  where id = v_member.user_id;

  update public.audit_logs set user_id = null where user_id = v_member.user_id;
  update public.branches set manager_id = null where manager_id = v_member.user_id;
  update public.business_members set created_by = null where created_by = v_member.user_id;
  update public.employee_permissions set granted_by = null where granted_by = v_member.user_id;
  update public.receipts set voided_by = null where voided_by = v_member.user_id;
  update public.receipts set served_by = null where served_by = v_member.user_id;
  update public.expenses set recorded_by = null where recorded_by = v_member.user_id;
  update public.mpesa_transactions set handled_by = null where handled_by = v_member.user_id;
  update public.stock_transfers set approved_by = null where approved_by = v_member.user_id;
  update public.stock_transfers set received_by = null where received_by = v_member.user_id;
  update public.stock_transfers set requested_by = null where requested_by = v_member.user_id;
  update public.till_reconciliations set reconciled_by = null where reconciled_by = v_member.user_id;
  delete from public.staff_messages
  where sender_id = v_member.user_id or recipient_id = v_member.user_id;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    v_member.business_id, auth.uid(), 'EMPLOYEE_DELETED', 'business_members', p_member_id::text,
    jsonb_build_object(
      'summary', coalesce(v_name, 'Mfanyakazi') || ' ameondolewa kwenye mfumo',
      'username', v_member.username,
      'role', v_member.role
    )
  );

  delete from public.business_members where id = p_member_id;
  delete from auth.users where id = v_member.user_id;

  return jsonb_build_object('success', true);
exception when others then
  raise exception 'Hitilafu ya kumwondoa mfanyakazi: %', sqlerrm;
end;
$$;

grant execute on function public.fn_delete_employee(uuid) to authenticated;
