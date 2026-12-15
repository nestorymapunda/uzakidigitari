-- Staff created by fn_create_employee had no auth identity, so sign-in rejected them.
-- Fill the missing login record for accounts that already exist, then create it for new staff.

update auth.users u
set
  instance_id = '00000000-0000-0000-0000-000000000000',
  confirmation_token = coalesce(confirmation_token, ''),
  recovery_token = coalesce(recovery_token, ''),
  email_change = coalesce(email_change, ''),
  email_change_token_new = coalesce(email_change_token_new, ''),
  raw_app_meta_data = coalesce(raw_app_meta_data, '{"provider":"email","providers":["email"]}'::jsonb),
  raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
    'sub', u.id::text,
    'email', u.email,
    'email_verified', true
  )
where u.id in (select user_id from public.business_members)
  and not exists (
    select 1 from auth.identities i
    where i.user_id = u.id and i.provider = 'email'
  );

insert into auth.identities (
  provider_id, user_id, identity_data, provider, created_at, updated_at
)
select
  u.id::text,
  u.id,
  jsonb_build_object(
    'sub', u.id::text,
    'email', u.email,
    'email_verified', true,
    'phone_verified', false,
    'full_name', coalesce(u.raw_user_meta_data->>'full_name', '')
  ),
  'email',
  now(),
  now()
from auth.users u
where u.email is not null
  and u.id in (select user_id from public.business_members)
  and not exists (
    select 1 from auth.identities i
    where i.user_id = u.id and i.provider = 'email'
  );

drop trigger if exists trg_guard_transfer_receiver on public.stock_transfers;

create or replace function public.fn_create_employee(
  p_business_id uuid,
  p_branch_id uuid,
  p_full_name text,
  p_phone text,
  p_wadhifa text,
  p_username text,
  p_password text,
  p_role text,
  p_is_active boolean default true,
  p_permissions text[] default '{}'::text[]
)
returns jsonb language plpgsql security definer as $$
declare
  v_new_user_id uuid;
  v_email text;
  v_member_id uuid;
  v_existing_username text;
begin
  if not public.is_business_admin(p_business_id) then
    raise exception 'Huna ruhusa ya kuunda akaunti za wafanyakazi';
  end if;

  if p_role not in ('MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') then
    raise exception 'Wadhifa si sahihi: %', p_role;
  end if;

  if p_username is null or btrim(p_username) = '' then
    raise exception 'Barua pepe inahitajika';
  end if;

  if lower(btrim(p_username)) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Jina la kuingia lazima liwe barua pepe halali';
  end if;

  if p_password is null or char_length(p_password) < 8 then
    raise exception 'Nenosiri lazima liwe na herufi 8 au zaidi. Herufi, nambari, au mchanganyiko unakubalika';
  end if;

  select username into v_existing_username
  from public.business_members
  where business_id = p_business_id and username = lower(btrim(p_username));

  if found then
    raise exception 'Barua pepe "%" inatumika tayari katika biashara hii', p_username;
  end if;

  v_email := lower(btrim(p_username));

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    gen_random_uuid(),
    'authenticated',
    'authenticated',
    v_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', p_full_name,
      'is_employee', true,
      'business_id', p_business_id,
      'username', v_email,
      'email', v_email,
      'email_verified', true,
      'phone_verified', false
    ),
    '', '', '', '',
    now(),
    now()
  ) returning id into v_new_user_id;

  update auth.users
  set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('sub', v_new_user_id::text)
  where id = v_new_user_id;

  insert into auth.identities (
    provider_id, user_id, identity_data, provider, created_at, updated_at
  ) values (
    v_new_user_id::text,
    v_new_user_id,
    jsonb_build_object(
      'sub', v_new_user_id::text,
      'email', v_email,
      'email_verified', true,
      'phone_verified', false,
      'full_name', p_full_name
    ),
    'email',
    now(),
    now()
  );

  insert into public.profiles (id, full_name, phone, username, is_employee, updated_at)
  values (v_new_user_id, p_full_name, p_phone, v_email, true, now())
  on conflict (id) do update
    set full_name = p_full_name, phone = p_phone, username = v_email,
        is_employee = true, updated_at = now();

  insert into public.business_members (
    business_id, branch_id, user_id, role, is_active,
    wadhifa, username, created_by
  ) values (
    p_business_id,
    case when p_branch_id = '00000000-0000-0000-0000-000000000000' then null else p_branch_id end,
    v_new_user_id,
    p_role,
    p_is_active,
    p_wadhifa,
    v_email,
    auth.uid()
  ) returning id into v_member_id;

  if array_length(p_permissions, 1) > 0 then
    insert into public.employee_permissions (business_id, member_id, permission, granted_by)
    select p_business_id, v_member_id, unnest(p_permissions), auth.uid();
  end if;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    p_business_id, auth.uid(), 'EMPLOYEE_CREATED', 'business_members', v_member_id::text,
    jsonb_build_object(
      'full_name', p_full_name,
      'username', v_email,
      'actor_name', p_full_name,
      'summary', 'Mfanyakazi ' || p_full_name || ' ameundwa (' || v_email || ')',
      'role', p_role
    )
  );

  return jsonb_build_object(
    'success', true,
    'user_id', v_new_user_id,
    'member_id', v_member_id,
    'username', v_email
  );
exception when others then
  raise exception 'Hitilafu ya kuunda mfanyakazi: %', sqlerrm;
end;
$$;
