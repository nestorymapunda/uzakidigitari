-- ============================================================
-- UZA KIDIGITALI — Migration 006: Full RBAC & Employee Management
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- ============================================================
-- STEP 1: Extend business_members with RBAC fields
-- ============================================================

-- Add last_login_at for audit tracking
ALTER TABLE public.business_members
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS wadhifa text, -- job title / position
  ADD COLUMN IF NOT EXISTS created_by uuid references auth.users(id),
  ADD COLUMN IF NOT EXISTS username text; -- optional employee username (unique per business)

-- Add unique constraint on (business_id, username) only where username is not null
CREATE UNIQUE INDEX IF NOT EXISTS idx_members_username_per_business
  ON public.business_members (business_id, username)
  WHERE username IS NOT NULL;

-- ============================================================
-- STEP 2: Granular Permissions Table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.employee_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.business_members(id) ON DELETE CASCADE,
  permission text NOT NULL,
  granted_by uuid REFERENCES auth.users(id),
  granted_at timestamptz DEFAULT now(),
  UNIQUE(member_id, permission)
);

CREATE INDEX IF NOT EXISTS idx_emp_perms_member ON public.employee_permissions(member_id);
CREATE INDEX IF NOT EXISTS idx_emp_perms_business ON public.employee_permissions(business_id);

ALTER TABLE public.employee_permissions ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- STEP 3: Update profiles with extra fields
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text,
  ADD COLUMN IF NOT EXISTS is_employee boolean DEFAULT false;

-- ============================================================
-- STEP 4: Helper functions for RBAC
-- ============================================================

-- Check if current user is OWNER_ADMIN of a business (stricter than is_admin_or_manager)
CREATE OR REPLACE FUNCTION public.is_business_admin(target_business_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_members
    WHERE business_id = target_business_id
      AND user_id = auth.uid()
      AND is_active = true
      AND role = 'OWNER_ADMIN'
  );
$$;

-- Check if current user has a specific permission in a business
CREATE OR REPLACE FUNCTION public.has_permission(target_business_id uuid, perm text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.business_members bm
    WHERE bm.business_id = target_business_id
      AND bm.user_id = auth.uid()
      AND bm.is_active = true
      AND (
        -- OWNER_ADMIN always has all permissions
        bm.role = 'OWNER_ADMIN'
        OR
        -- Check explicit permission grant
        EXISTS (
          SELECT 1 FROM public.employee_permissions ep
          WHERE ep.member_id = bm.id
            AND ep.permission = perm
        )
      )
  );
$$;

-- Get member_id for current user in a business
CREATE OR REPLACE FUNCTION public.my_member_id(target_business_id uuid)
RETURNS uuid LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT id FROM public.business_members
  WHERE business_id = target_business_id
    AND user_id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

-- ============================================================
-- STEP 5: RPC — Admin creates an employee account
-- This uses supabase_admin role via security definer
-- The admin must be authenticated and OWNER_ADMIN of the business
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_create_employee(
  p_business_id uuid,
  p_branch_id uuid,
  p_full_name text,
  p_phone text,
  p_wadhifa text,
  p_username text,
  p_password text,
  p_role text,
  p_is_active boolean DEFAULT true,
  p_permissions text[] DEFAULT '{}'::text[]
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_new_user_id uuid;
  v_email text;
  v_member_id uuid;
  v_existing_username text;
BEGIN
  -- SECURITY: Only OWNER_ADMIN can call this
  IF NOT public.is_business_admin(p_business_id) THEN
    RAISE EXCEPTION 'Huna ruhusa ya kuunda akaunti za wafanyakazi';
  END IF;

  -- Validate role (cannot create OWNER_ADMIN via this function)
  IF p_role NOT IN ('MANAGER', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') THEN
    RAISE EXCEPTION 'Wadhifa si sahihi: %', p_role;
  END IF;

  -- Check username uniqueness per business
  SELECT username INTO v_existing_username
  FROM public.business_members
  WHERE business_id = p_business_id AND username = p_username;

  IF FOUND THEN
    RAISE EXCEPTION 'Jina la kuingia "%" linatumika tayari katika biashara hii', p_username;
  END IF;

  -- Build a synthetic internal email (employees use username+businessId as email internally)
  -- Format: username__businessshortid@employee.uzakidigitali.internal
  v_email := lower(trim(p_username)) || '__' || substring(p_business_id::text, 1, 8) || '@employee.uzakidigitali.internal';

  -- Create auth user via admin API (security definer allows this)
  INSERT INTO auth.users (
    id,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_user_meta_data,
    role,
    aud,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_email,
    crypt(p_password, gen_salt('bf')),
    now(), -- auto-confirm employee accounts
    jsonb_build_object(
      'full_name', p_full_name,
      'is_employee', true,
      'business_id', p_business_id,
      'username', p_username
    ),
    'authenticated',
    'authenticated',
    now(),
    now()
  ) RETURNING id INTO v_new_user_id;

  -- Create profile
  INSERT INTO public.profiles (id, full_name, phone, username, is_employee, updated_at)
  VALUES (v_new_user_id, p_full_name, p_phone, p_username, true, now())
  ON CONFLICT (id) DO UPDATE
    SET full_name = p_full_name, phone = p_phone, username = p_username,
        is_employee = true, updated_at = now();

  -- Create business membership
  INSERT INTO public.business_members (
    business_id, branch_id, user_id, role, is_active,
    wadhifa, username, created_by
  ) VALUES (
    p_business_id,
    CASE WHEN p_branch_id = '00000000-0000-0000-0000-000000000000' THEN NULL ELSE p_branch_id END,
    v_new_user_id,
    p_role,
    p_is_active,
    p_wadhifa,
    p_username,
    auth.uid()
  ) RETURNING id INTO v_member_id;

  -- Grant permissions
  IF array_length(p_permissions, 1) > 0 THEN
    INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
    SELECT p_business_id, v_member_id, unnest(p_permissions), auth.uid();
  END IF;

  -- Audit log
  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    p_business_id, auth.uid(), 'EMPLOYEE_CREATED', 'business_members', v_member_id::text,
    jsonb_build_object(
      'full_name', p_full_name,
      'username', p_username,
      'role', p_role,
      'wadhifa', p_wadhifa,
      'created_by', auth.uid()
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_new_user_id,
    'member_id', v_member_id,
    'username', p_username
  );
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kuunda mfanyakazi: %', SQLERRM;
END;
$$;

-- ============================================================
-- STEP 6: RPC — Admin updates employee info
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_update_employee(
  p_member_id uuid,
  p_full_name text,
  p_phone text,
  p_wadhifa text,
  p_role text,
  p_branch_id uuid,
  p_is_active boolean,
  p_permissions text[]
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
BEGIN
  -- Load member
  SELECT * INTO v_member FROM public.business_members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mfanyakazi haonekani';
  END IF;

  -- SECURITY: Only OWNER_ADMIN of the same business can update
  IF NOT public.is_business_admin(v_member.business_id) THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha taarifa za mfanyakazi';
  END IF;

  -- Cannot change role of OWNER_ADMIN
  IF v_member.role = 'OWNER_ADMIN' THEN
    RAISE EXCEPTION 'Huwezi kubadilisha wadhifa wa Mmiliki/Admin';
  END IF;

  -- Validate new role
  IF p_role NOT IN ('MANAGER', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') THEN
    RAISE EXCEPTION 'Wadhifa si sahihi';
  END IF;

  -- Update membership
  UPDATE public.business_members SET
    wadhifa = p_wadhifa,
    role = p_role,
    is_active = p_is_active,
    branch_id = CASE WHEN p_branch_id = '00000000-0000-0000-0000-000000000000' THEN NULL ELSE p_branch_id END
  WHERE id = p_member_id;

  -- Update profile
  UPDATE public.profiles SET
    full_name = p_full_name,
    phone = p_phone,
    updated_at = now()
  WHERE id = v_member.user_id;

  -- Replace permissions
  DELETE FROM public.employee_permissions WHERE member_id = p_member_id;
  IF array_length(p_permissions, 1) > 0 THEN
    INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
    SELECT v_member.business_id, p_member_id, unnest(p_permissions), auth.uid();
  END IF;

  -- Audit log
  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    v_member.business_id, auth.uid(), 'EMPLOYEE_UPDATED', 'business_members', p_member_id::text,
    jsonb_build_object(
      'full_name', p_full_name,
      'role', p_role,
      'is_active', p_is_active,
      'permissions', p_permissions
    )
  );

  RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kusasisha mfanyakazi: %', SQLERRM;
END;
$$;

-- ============================================================
-- STEP 7: RPC — Admin resets employee password
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_reset_employee_password(
  p_member_id uuid,
  p_new_password text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
BEGIN
  SELECT * INTO v_member FROM public.business_members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mfanyakazi haonekani';
  END IF;

  -- SECURITY: Only OWNER_ADMIN of the same business
  IF NOT public.is_business_admin(v_member.business_id) THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha nenosiri';
  END IF;

  -- Cannot reset OWNER_ADMIN password via this function
  IF v_member.role = 'OWNER_ADMIN' THEN
    RAISE EXCEPTION 'Tumia njia ya kawaida kubadilisha nenosiri lako';
  END IF;

  -- Update password in auth.users
  UPDATE auth.users
  SET encrypted_password = crypt(p_new_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = v_member.user_id;

  -- Audit log
  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    v_member.business_id, auth.uid(), 'EMPLOYEE_PASSWORD_RESET', 'business_members', p_member_id::text,
    jsonb_build_object('reset_by', auth.uid())
  );

  RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kubadilisha nenosiri: %', SQLERRM;
END;
$$;

-- ============================================================
-- STEP 8: RPC — Toggle employee account active/inactive
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_toggle_employee_status(
  p_member_id uuid,
  p_is_active boolean
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
  v_action text;
BEGIN
  SELECT * INTO v_member FROM public.business_members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mfanyakazi haonekani';
  END IF;

  IF NOT public.is_business_admin(v_member.business_id) THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha hali ya akaunti';
  END IF;

  IF v_member.role = 'OWNER_ADMIN' THEN
    RAISE EXCEPTION 'Huwezi kuzima akaunti ya Mmiliki/Admin';
  END IF;

  UPDATE public.business_members SET is_active = p_is_active WHERE id = p_member_id;

  v_action := CASE WHEN p_is_active THEN 'EMPLOYEE_ACTIVATED' ELSE 'EMPLOYEE_DEACTIVATED' END;

  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    v_member.business_id, auth.uid(), v_action, 'business_members', p_member_id::text,
    jsonb_build_object('is_active', p_is_active, 'changed_by', auth.uid())
  );

  RETURN jsonb_build_object('success', true, 'is_active', p_is_active);
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kubadilisha hali: %', SQLERRM;
END;
$$;

-- ============================================================
-- STEP 9: RPC — Employee login via username (internal auth)
-- Validates username+password for employees and returns a session
-- Actually we rely on Supabase signInWithPassword using the internal email
-- This RPC resolves username→email for the frontend
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_resolve_employee_email(
  p_username text,
  p_business_identifier text -- business_id substring (first 8 chars)
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_email text;
BEGIN
  -- Build the internal email from username and business identifier
  v_email := lower(trim(p_username)) || '__' || lower(trim(p_business_identifier)) || '@employee.uzakidigitali.internal';
  RETURN v_email;
END;
$$;

-- RPC to get employee's business after login (by user_id)
CREATE OR REPLACE FUNCTION public.fn_get_employee_business(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
  v_business record;
BEGIN
  SELECT bm.*, b.name as business_name, b.id as biz_id
  INTO v_member
  FROM public.business_members bm
  JOIN public.businesses b ON b.id = bm.business_id
  WHERE bm.user_id = p_user_id AND bm.is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  -- Update last_login_at
  UPDATE public.business_members
  SET last_login_at = now()
  WHERE id = v_member.id;

  RETURN jsonb_build_object(
    'found', true,
    'business_id', v_member.biz_id,
    'business_name', v_member.business_name,
    'role', v_member.role,
    'member_id', v_member.id,
    'is_active', v_member.is_active
  );
END;
$$;

-- ============================================================
-- STEP 10: RLS for employee_permissions
-- ============================================================

-- Only OWNER_ADMIN can manage permissions
DROP POLICY IF EXISTS "Admins manage permissions" ON public.employee_permissions;
CREATE POLICY "Admins manage permissions" ON public.employee_permissions
  FOR ALL USING (is_business_admin(business_id));

-- Members can read their own permissions
DROP POLICY IF EXISTS "Members read own permissions" ON public.employee_permissions;
CREATE POLICY "Members read own permissions" ON public.employee_permissions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.business_members bm
      WHERE bm.id = member_id AND bm.user_id = auth.uid()
    )
    OR is_business_admin(business_id)
  );

-- ============================================================
-- STEP 11: Strengthen existing RLS policies
-- ============================================================

-- Businesses: only OWNER can change business settings
DROP POLICY IF EXISTS "Owner can update business" ON public.businesses;
CREATE POLICY "Owner can update business" ON public.businesses
  FOR UPDATE USING (owner_id = auth.uid());

-- business_members: tighten Admins manage members to use is_business_admin
DROP POLICY IF EXISTS "Admins manage members" ON public.business_members;
CREATE POLICY "Admins manage members" ON public.business_members
  FOR ALL USING (is_business_admin(business_id));

-- Products: only OWNER_ADMIN and MANAGER can create/edit/delete
DROP POLICY IF EXISTS "Privileged users manage products" ON public.products;
CREATE POLICY "Privileged users manage products" ON public.products
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.business_members bm
      WHERE bm.business_id = products.business_id
        AND bm.user_id = auth.uid()
        AND bm.is_active = true
        AND (
          bm.role IN ('OWNER_ADMIN', 'MANAGER', 'STOREKEEPER')
          OR EXISTS (
            SELECT 1 FROM public.employee_permissions ep
            WHERE ep.member_id = bm.id
              AND ep.permission IN ('products.create', 'products.edit', 'products.delete')
          )
        )
    )
  );

-- ============================================================
-- STEP 12: Grant execute permissions on new RPCs
-- ============================================================
GRANT EXECUTE ON FUNCTION public.fn_create_employee TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_update_employee TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_reset_employee_password TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_toggle_employee_status TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_resolve_employee_email TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.fn_get_employee_business TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_business_admin TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_member_id TO authenticated;

-- ============================================================
-- STEP 13: Default permissions for existing OWNER_ADMIN members
-- (No explicit permissions needed — they have all permissions via role check)
-- ============================================================

-- Insert default permissions for MANAGER role members (existing ones)
-- Managers get operational permissions by default
INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
SELECT
  bm.business_id,
  bm.id,
  unnest(ARRAY[
    'sales.view', 'sales.create', 'sales.edit', 'sales.delete',
    'products.view', 'products.create', 'products.edit', 'products.delete',
    'stock.view', 'stock.create', 'stock.edit', 'stock.delete',
    'customers.view', 'customers.create', 'customers.edit', 'customers.delete',
    'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.delete',
    'mpesa.view', 'mpesa.create', 'mpesa.edit',
    'reports.view',
    'employees.view'
  ]),
  (SELECT owner_id FROM public.businesses WHERE id = bm.business_id LIMIT 1)
FROM public.business_members bm
WHERE bm.role = 'MANAGER'
ON CONFLICT (member_id, permission) DO NOTHING;

-- Cashiers get sales permissions by default
INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
SELECT
  bm.business_id,
  bm.id,
  unnest(ARRAY[
    'sales.view', 'sales.create',
    'products.view',
    'stock.view',
    'customers.view', 'customers.create',
    'mpesa.view', 'mpesa.create'
  ]),
  (SELECT owner_id FROM public.businesses WHERE id = bm.business_id LIMIT 1)
FROM public.business_members bm
WHERE bm.role = 'CASHIER'
ON CONFLICT (member_id, permission) DO NOTHING;

-- Storekeeers get stock permissions by default
INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
SELECT
  bm.business_id,
  bm.id,
  unnest(ARRAY[
    'products.view', 'products.create', 'products.edit',
    'stock.view', 'stock.create', 'stock.edit',
    'customers.view'
  ]),
  (SELECT owner_id FROM public.businesses WHERE id = bm.business_id LIMIT 1)
FROM public.business_members bm
WHERE bm.role = 'STOREKEEPER'
ON CONFLICT (member_id, permission) DO NOTHING;

-- M-Pesa agents
INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
SELECT
  bm.business_id,
  bm.id,
  unnest(ARRAY[
    'mpesa.view', 'mpesa.create', 'mpesa.edit',
    'customers.view'
  ]),
  (SELECT owner_id FROM public.businesses WHERE id = bm.business_id LIMIT 1)
FROM public.business_members bm
WHERE bm.role = 'MPESA_AGENT'
ON CONFLICT (member_id, permission) DO NOTHING;
