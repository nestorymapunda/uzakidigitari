-- Let the owner grant branch-to-branch product transfer from the Bidhaa permission box.
-- Existing owner, manager, and storekeeper access stays in place.

create or replace function public.has_transfer_permission(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members bm
    where bm.business_id = target_business_id
      and bm.user_id = auth.uid()
      and bm.is_active = true
      and (
        bm.role in ('OWNER_ADMIN', 'MANAGER', 'STOREKEEPER')
        or exists (
          select 1
          from public.employee_permissions ep
          where ep.member_id = bm.id
            and ep.permission in ('products.transfer', 'stock.transfer')
        )
      )
  );
$$;

revoke all on function public.has_transfer_permission(uuid) from public;
grant execute on function public.has_transfer_permission(uuid) to authenticated;

drop policy if exists "Members create transfers" on public.stock_transfers;
drop policy if exists "Permitted users create transfers" on public.stock_transfers;
create policy "Permitted users create transfers"
  on public.stock_transfers
  for insert
  to authenticated
  with check (public.has_transfer_permission(business_id));

drop policy if exists "Members insert transfer items" on public.stock_transfer_items;
drop policy if exists "Permitted users insert transfer items" on public.stock_transfer_items;
create policy "Permitted users insert transfer items"
  on public.stock_transfer_items
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.stock_transfers st
      where st.id = stock_transfer_items.transfer_id
        and public.has_transfer_permission(st.business_id)
    )
  );

create or replace function public.fn_advance_transfer_status(
  p_transfer_id uuid,
  p_new_status text,
  p_variance_reason text default null,
  p_received_items jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
  v_source public.products%rowtype;
  v_dest_product uuid;
  v_item_name text;
  v_unit text;
  v_cost numeric;
  v_sale numeric;
  v_reorder numeric;
  v_category text;
begin
  select * into v_transfer from public.stock_transfers
  where id = p_transfer_id for update;

  if not found then
    raise exception 'Uhamisho haupatikani';
  end if;

  if not public.is_business_member(v_transfer.business_id) then
    raise exception 'Huna ruhusa ya uhamisho huu';
  end if;

  if not public.has_transfer_permission(v_transfer.business_id) then
    raise exception 'Huna ruhusa ya kuhamisha bidhaa kati ya matawi';
  end if;

  if p_new_status in ('APPROVED', 'REJECTED', 'IN_TRANSIT')
     and not public.is_admin_or_manager(v_transfer.business_id) then
    raise exception 'Ni mmiliki au meneja tu anayeweza kuidhinisha au kutuma uhamisho';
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

      v_unit := 'kipande';
      v_cost := 0;
      v_sale := 0;
      v_reorder := 0;
      v_category := null;
      v_item_name := nullif(btrim(coalesce(v_transfer_item.product_name, '')), '');
      if v_transfer_item.product_id is not null then
        select * into v_source from public.products where id = v_transfer_item.product_id;
        if found then
          v_item_name := v_source.name;
          v_unit := coalesce(v_source.unit, 'kipande');
          v_cost := coalesce(v_source.cost_price, 0);
          v_sale := coalesce(v_source.sale_price, 0);
          v_reorder := coalesce(v_source.reorder_level, 0);
          v_category := v_source.category;
        end if;
      end if;
      if v_item_name is null then
        raise exception 'Jina la bidhaa ya uhamisho halipo';
      end if;

      v_dest_product := null;
      select i.product_id into v_dest_product
      from public.inventory i
      join public.products p on p.id = i.product_id
      where i.branch_id = v_transfer.to_branch_id
        and lower(btrim(p.name)) = lower(btrim(v_item_name))
      limit 1;

      if v_dest_product is null then
        insert into public.products (
          business_id, name, sku, unit, cost_price, sale_price, reorder_level, category, is_active
        ) values (
          v_transfer.business_id,
          v_item_name,
          null,
          v_unit,
          v_cost,
          v_sale,
          v_reorder,
          v_category,
          true
        ) returning id into v_dest_product;
      end if;

      insert into public.inventory (business_id, branch_id, product_id, quantity_on_hand)
      values (
        v_transfer.business_id, v_transfer.to_branch_id,
        v_dest_product,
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

  select string_agg(coalesce(ti.product_name, p.name) || ' x ' || ti.quantity_sent::text, ', ')
    into v_items
  from public.stock_transfer_items ti
  left join public.products p on p.id = ti.product_id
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
