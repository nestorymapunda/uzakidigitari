-- Owners must be able to read the business they just created.
-- Otherwise INSERT ... RETURNING fails before the membership row exists.
drop policy if exists "Members read own businesses" on public.businesses;
create policy "Members read own businesses" on public.businesses
  for select to authenticated
  using (
    public.is_business_member(id)
    or owner_id = (select auth.uid())
  );

drop policy if exists "Authenticated users create businesses" on public.businesses;
create policy "Authenticated users create businesses" on public.businesses
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "Members read coworker profiles" on public.profiles;
create policy "Members read coworker profiles" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.business_members mine
      join public.business_members theirs on theirs.business_id = mine.business_id
      where mine.user_id = (select auth.uid())
        and mine.is_active = true
        and theirs.user_id = profiles.id
    )
  );

alter table public.receipts add column if not exists seller_name text;

update public.receipts r
set seller_name = coalesce(p.full_name, 'Muuzaji')
from public.profiles p
where p.id = r.served_by
  and (r.seller_name is null or btrim(r.seller_name) = '');

create or replace function public.fn_apply_sale(
  p_business_id uuid,
  p_branch_id uuid,
  p_customer_id uuid,
  p_items jsonb,
  p_subtotal numeric,
  p_discount numeric,
  p_total numeric,
  p_payment_method text,
  p_cash_amount numeric default 0,
  p_mpesa_amount numeric default 0,
  p_deni_amount numeric default 0,
  p_mpesa_reference text default null,
  p_customer_phone text default null
)
returns jsonb language plpgsql security definer as $$
declare
  v_receipt_id uuid;
  v_receipt_number text;
  v_verify_token text;
  v_item jsonb;
  v_product_id uuid;
  v_qty numeric;
  v_inventory_qty numeric;
  v_seller_name text;
begin
  select coalesce(nullif(btrim(full_name), ''), 'Muuzaji')
    into v_seller_name
  from public.profiles
  where id = auth.uid();
  if v_seller_name is null then
    v_seller_name := 'Muuzaji';
  end if;

  v_receipt_number := public.next_receipt_number(p_business_id);
  v_verify_token := replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_');

  insert into public.receipts (
    business_id, branch_id, receipt_number, verify_token,
    served_by, seller_name, customer_id,
    subtotal, discount, total,
    payment_method, cash_amount, mpesa_amount, deni_amount, mpesa_reference,
    status
  ) values (
    p_business_id, p_branch_id, v_receipt_number, v_verify_token,
    auth.uid(), v_seller_name, p_customer_id,
    p_subtotal, p_discount, p_total,
    p_payment_method, p_cash_amount, p_mpesa_amount, p_deni_amount, p_mpesa_reference,
    'COMPLETED'
  ) returning id into v_receipt_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;

    insert into public.receipt_items (receipt_id, product_id, product_name, quantity, unit_price, line_total)
    values (
      v_receipt_id,
      v_product_id,
      v_item->>'product_name',
      v_qty,
      (v_item->>'unit_price')::numeric,
      (v_item->>'line_total')::numeric
    );

    select quantity_on_hand into v_inventory_qty
    from public.inventory
    where branch_id = p_branch_id and product_id = v_product_id
    for update;

    if v_inventory_qty is null or v_inventory_qty < v_qty then
      raise exception 'Stock haitoshi kwa bidhaa hii';
    end if;

    update public.inventory
    set quantity_on_hand = quantity_on_hand - v_qty,
        updated_at = now()
    where branch_id = p_branch_id and product_id = v_product_id;
  end loop;

  if p_customer_id is not null and p_deni_amount > 0 then
    update public.customers
    set outstanding_debt = outstanding_debt + p_deni_amount,
        last_purchase_at = now()
    where id = p_customer_id;
  elsif p_customer_id is not null then
    update public.customers
    set last_purchase_at = now()
    where id = p_customer_id;
  end if;

  if p_mpesa_amount > 0 then
    insert into public.mpesa_transactions (
      business_id, branch_id, direction, amount,
      customer_phone, reference, handled_by
    ) values (
      p_business_id, p_branch_id, 'DEPOSIT', p_mpesa_amount,
      p_customer_phone, p_mpesa_reference, auth.uid()
    );
  end if;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    p_business_id, auth.uid(), 'SALE_CREATED', 'receipts', v_receipt_id::text,
    jsonb_build_object(
      'receipt_number', v_receipt_number,
      'total', p_total,
      'payment_method', p_payment_method,
      'actor_name', v_seller_name,
      'seller_name', v_seller_name,
      'summary', v_seller_name || ' ameuza risiti ' || v_receipt_number
    )
  );

  if p_total >= 500000 then
    insert into public.notifications (business_id, branch_id, type, message)
    values (
      p_business_id, p_branch_id, 'LARGE_SALE',
      'Mauzo makubwa yamerekodi: TZS ' || to_char(p_total, 'FM999,999,999') || ' — Risiti ' || v_receipt_number
    );
  end if;

  return jsonb_build_object(
    'receipt_id', v_receipt_id,
    'receipt_number', v_receipt_number,
    'verify_token', v_verify_token,
    'seller_name', v_seller_name,
    'success', true
  );
exception when others then
  raise exception 'Hitilafu katika mauzo: %', sqlerrm;
end;
$$;

create or replace function public.fn_advance_transfer_status(
  p_transfer_id uuid,
  p_new_status text,
  p_variance_reason text default null,
  p_received_items jsonb default null
)
returns jsonb language plpgsql security definer as $$
declare
  v_transfer record;
  v_item record;
  v_ri jsonb;
  v_transfer_item record;
  v_have numeric;
  v_name text;
  v_actor text;
  v_from text;
  v_to text;
  v_items text;
  v_summary text;
  v_received numeric;
begin
  select * into v_transfer from public.stock_transfers
  where id = p_transfer_id for update;

  if not found then
    raise exception 'Uhamisho haupatikani';
  end if;

  if not public.is_business_member(v_transfer.business_id) then
    raise exception 'Huna ruhusa ya uhamisho huu';
  end if;

  if not (
    (v_transfer.status = 'PENDING' and p_new_status in ('APPROVED','REJECTED')) or
    (v_transfer.status = 'APPROVED' and p_new_status = 'IN_TRANSIT') or
    (v_transfer.status = 'IN_TRANSIT' and p_new_status = 'RECEIVED')
  ) then
    raise exception 'Mabadiliko ya hali si sahihi: % → %', v_transfer.status, p_new_status;
  end if;

  if p_new_status = 'RECEIVED' and not exists (
    select 1 from public.business_members bm
    where bm.business_id = v_transfer.business_id
      and bm.user_id = auth.uid()
      and bm.is_active = true
      and (
        bm.branch_id = v_transfer.to_branch_id
        or (bm.branch_id is null and bm.role in ('OWNER_ADMIN', 'MANAGER'))
      )
  ) then
    raise exception 'Hatua ya mwisho inafanywa na mpokeaji wa tawi lengwa tu';
  end if;

  if p_new_status = 'IN_TRANSIT' then
    for v_item in
      select * from public.stock_transfer_items where transfer_id = p_transfer_id
    loop
      if v_item.quantity_sent is null or v_item.quantity_sent <= 0 then
        raise exception 'Kiasi cha uhamisho lazima kiwe zaidi ya sifuri';
      end if;

      select p.name, coalesce(i.quantity_on_hand, 0)
        into v_name, v_have
      from public.products p
      left join public.inventory i
        on i.product_id = p.id and i.branch_id = v_transfer.from_branch_id
      where p.id = v_item.product_id;

      if v_have < v_item.quantity_sent then
        raise exception 'Uhamisho umekataliwa: % inayotakiwa ni %, iliyopo ni %',
          coalesce(v_name, 'bidhaa'), v_item.quantity_sent, v_have;
      end if;

      update public.inventory
      set quantity_on_hand = quantity_on_hand - v_item.quantity_sent,
          updated_at = now()
      where branch_id = v_transfer.from_branch_id
        and product_id = v_item.product_id
        and quantity_on_hand >= v_item.quantity_sent;

      if not found then
        raise exception 'Uhamisho umekataliwa: stock ya % haitoshi', coalesce(v_name, 'bidhaa');
      end if;
    end loop;

    update public.stock_transfers
    set status = 'IN_TRANSIT', updated_at = now(), approved_by = coalesce(approved_by, auth.uid())
    where id = p_transfer_id;
  end if;

  if p_new_status = 'RECEIVED' then
    if p_received_items is null then
      raise exception 'Kiasi kilichopokelewa kinahitajika';
    end if;

    for v_ri in select * from jsonb_array_elements(p_received_items)
    loop
      v_received := (v_ri->>'quantity_received')::numeric;
      if v_received is null or v_received < 0 then
        raise exception 'Kiasi kilichopokelewa hakiwezi kuwa hasi';
      end if;

      select * into v_transfer_item from public.stock_transfer_items
      where id = (v_ri->>'transfer_item_id')::uuid;

      update public.stock_transfer_items
      set quantity_received = v_received
      where id = (v_ri->>'transfer_item_id')::uuid;

      insert into public.inventory (business_id, branch_id, product_id, quantity_on_hand)
      values (
        v_transfer.business_id, v_transfer.to_branch_id,
        v_transfer_item.product_id,
        v_received
      )
      on conflict (branch_id, product_id)
      do update set
        quantity_on_hand = inventory.quantity_on_hand + v_received,
        updated_at = now();
    end loop;

    update public.stock_transfers
    set status = 'RECEIVED',
        variance_reason = p_variance_reason,
        received_by = auth.uid(),
        updated_at = now()
    where id = p_transfer_id;

    insert into public.notifications (business_id, branch_id, type, message)
    values (
      v_transfer.business_id, v_transfer.to_branch_id, 'TRANSFER_RECEIVED',
      'Uhamisho wa bidhaa umefika tawi lako'
    );
  end if;

  if p_new_status = 'APPROVED' then
    update public.stock_transfers
    set status = 'APPROVED', approved_by = auth.uid(), updated_at = now()
    where id = p_transfer_id;

    insert into public.notifications (business_id, branch_id, type, message)
    values (
      v_transfer.business_id, v_transfer.from_branch_id, 'TRANSFER_PENDING',
      'Uhamisho wa bidhaa umeidhinishwa — tayari kutumwa'
    );
  end if;

  if p_new_status = 'REJECTED' then
    update public.stock_transfers
    set status = 'REJECTED', approved_by = auth.uid(), updated_at = now()
    where id = p_transfer_id;
  end if;

  select coalesce(nullif(btrim(full_name), ''), 'Mtumiaji') into v_actor
  from public.profiles where id = auth.uid();

  select name into v_from from public.branches where id = v_transfer.from_branch_id;
  select name into v_to from public.branches where id = v_transfer.to_branch_id;

  select string_agg(p.name || ' x ' || ti.quantity_sent::text, ', ')
    into v_items
  from public.stock_transfer_items ti
  join public.products p on p.id = ti.product_id
  where ti.transfer_id = p_transfer_id;

  v_summary := coalesce(v_actor, 'Mtumiaji') || ' — ' ||
    case p_new_status
      when 'APPROVED' then 'ameidhinisha uhamisho'
      when 'IN_TRANSIT' then 'ametuma bidhaa'
      when 'RECEIVED' then 'amethibitisha upokeaji'
      when 'REJECTED' then 'amekataa uhamisho'
      else 'amebadilisha uhamisho'
    end ||
    ' (' || coalesce(v_from, '') || ' → ' || coalesce(v_to, '') || ')' ||
    case when v_items is not null then ': ' || v_items else '' end;

  insert into public.audit_logs (
    business_id, user_id, action, table_name, record_id, old_data, new_data
  ) values (
    v_transfer.business_id, auth.uid(),
    'TRANSFER_STATUS_CHANGED', 'stock_transfers', p_transfer_id::text,
    jsonb_build_object('status', v_transfer.status),
    jsonb_build_object(
      'status', p_new_status,
      'actor_name', coalesce(v_actor, 'Mtumiaji'),
      'from_branch', v_from,
      'to_branch', v_to,
      'items', v_items,
      'summary', v_summary
    )
  );

  return jsonb_build_object('success', true, 'new_status', p_new_status);
exception when others then
  raise exception 'Hitilafu ya uhamisho: %', sqlerrm;
end;
$$;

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
    id, email, encrypted_password, email_confirmed_at,
    raw_user_meta_data, role, aud, created_at, updated_at
  ) values (
    gen_random_uuid(),
    v_email,
    crypt(p_password, gen_salt('bf')),
    now(),
    jsonb_build_object(
      'full_name', p_full_name,
      'is_employee', true,
      'business_id', p_business_id,
      'username', v_email
    ),
    'authenticated',
    'authenticated',
    now(),
    now()
  ) returning id into v_new_user_id;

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

create or replace function public.fn_reset_employee_password(
  p_member_id uuid,
  p_new_password text
)
returns jsonb language plpgsql security definer as $$
declare
  v_member record;
begin
  if p_new_password is null or char_length(p_new_password) < 8 then
    raise exception 'Nenosiri lazima liwe na herufi 8 au zaidi. Herufi, nambari, au mchanganyiko unakubalika';
  end if;

  select * into v_member from public.business_members where id = p_member_id;
  if not found then
    raise exception 'Mfanyakazi haonekani';
  end if;

  if not public.is_business_admin(v_member.business_id) then
    raise exception 'Huna ruhusa ya kubadilisha nenosiri';
  end if;

  if v_member.role = 'OWNER_ADMIN' then
    raise exception 'Tumia njia ya kawaida kubadilisha nenosiri lako';
  end if;

  update auth.users
  set encrypted_password = crypt(p_new_password, gen_salt('bf')),
      updated_at = now()
  where id = v_member.user_id;

  insert into public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  values (
    v_member.business_id, auth.uid(), 'EMPLOYEE_PASSWORD_RESET', 'business_members', p_member_id::text,
    jsonb_build_object('summary', 'Nenosiri la mfanyakazi limebadilishwa')
  );

  return jsonb_build_object('success', true);
exception when others then
  raise exception 'Hitilafu ya kubadilisha nenosiri: %', sqlerrm;
end;
$$;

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
  if position('@' in coalesce(p_username, '')) > 0 then
    return lower(trim(p_username));
  end if;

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

create or replace function public.fn_delete_notification(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business uuid;
begin
  select business_id into v_business from public.notifications where id = p_id;
  if v_business is null then
    return;
  end if;
  if not public.is_business_member(v_business) then
    raise exception 'Huna ruhusa ya kufuta arifa hii';
  end if;
  delete from public.notifications where id = p_id;
end;
$$;

grant execute on function public.fn_apply_sale(
  uuid, uuid, uuid, jsonb, numeric, numeric, numeric, text, numeric, numeric, numeric, text, text
) to authenticated;
grant execute on function public.fn_advance_transfer_status(uuid, text, text, jsonb) to authenticated;
grant execute on function public.fn_create_employee(
  uuid, uuid, text, text, text, text, text, text, boolean, text[]
) to authenticated;
grant execute on function public.fn_reset_employee_password(uuid, text) to authenticated;
grant execute on function public.fn_resolve_employee_email(text, text) to anon, authenticated;
grant execute on function public.fn_delete_notification(uuid) to authenticated;
