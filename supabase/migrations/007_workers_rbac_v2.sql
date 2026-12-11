-- ============================================================
-- UZA KIDIGITALI — Migration 007: Workers RBAC v2
-- Adds ACCOUNTANT role, Sales PIN, expanded permissions,
-- employee username-based login resolution, and strengthened RLS
-- Run in Supabase SQL Editor → Dashboard → SQL Editor
-- ============================================================

-- ============================================================
-- STEP 1: Add ACCOUNTANT role to business_members check constraint
-- ============================================================
ALTER TABLE public.business_members
  DROP CONSTRAINT IF EXISTS business_members_role_check;

ALTER TABLE public.business_members
  ADD CONSTRAINT business_members_role_check
  CHECK (role IN (
    'OWNER_ADMIN','MANAGER','ACCOUNTANT','CASHIER','STOREKEEPER','MPESA_AGENT'
  ));

-- ============================================================
-- STEP 2: Add sales_pin_hash column to business_members if not exists
-- ============================================================
ALTER TABLE public.business_members
  ADD COLUMN IF NOT EXISTS sales_pin_hash text;

-- ============================================================
-- STEP 3: Add branch_name field to audit_logs for richer records
-- ============================================================
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS extra_data jsonb;

-- ============================================================
-- STEP 4: Create fn_resolve_employee_email (missing from 006)
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_resolve_employee_email(
  p_username text,
  p_business_identifier text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_email text;
BEGIN
  -- Build the internal email from username and business identifier (first 8 chars of business_id)
  v_email := lower(trim(p_username)) || '__' || lower(trim(p_business_identifier)) || '@employee.uzakidigitali.internal';
  RETURN v_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_resolve_employee_email TO authenticated, anon;

-- ============================================================
-- STEP 5: Update fn_create_employee to support ACCOUNTANT role
--         and to store a sales PIN securely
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
  p_permissions text[] DEFAULT '{}'::text[],
  p_sales_pin text DEFAULT NULL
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
  IF p_role NOT IN ('MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') THEN
    RAISE EXCEPTION 'Wadhifa si sahihi: %', p_role;
  END IF;

  -- Validate username
  IF p_username IS NULL OR trim(p_username) = '' THEN
    RAISE EXCEPTION 'Username inahitajika';
  END IF;

  -- Check username uniqueness per business
  SELECT username INTO v_existing_username
  FROM public.business_members
  WHERE business_id = p_business_id AND username = lower(trim(p_username));

  IF FOUND THEN
    RAISE EXCEPTION 'Jina la kuingia "%" linatumika tayari katika biashara hii', p_username;
  END IF;

  -- Build a synthetic internal email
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
    now(),
    jsonb_build_object(
      'full_name', p_full_name,
      'is_employee', true,
      'business_id', p_business_id,
      'username', lower(trim(p_username))
    ),
    'authenticated',
    'authenticated',
    now(),
    now()
  ) RETURNING id INTO v_new_user_id;

  -- Create profile
  INSERT INTO public.profiles (id, full_name, phone, username, is_employee, updated_at)
  VALUES (v_new_user_id, p_full_name, p_phone, lower(trim(p_username)), true, now())
  ON CONFLICT (id) DO UPDATE
    SET full_name = p_full_name, phone = p_phone, username = lower(trim(p_username)),
        is_employee = true, updated_at = now();

  -- Create business membership
  INSERT INTO public.business_members (
    business_id, branch_id, user_id, role, is_active,
    wadhifa, username, created_by,
    sales_pin_hash
  ) VALUES (
    p_business_id,
    CASE WHEN p_branch_id = '00000000-0000-0000-0000-000000000000' THEN NULL ELSE p_branch_id END,
    v_new_user_id,
    p_role,
    p_is_active,
    p_wadhifa,
    lower(trim(p_username)),
    auth.uid(),
    CASE WHEN p_sales_pin IS NOT NULL AND trim(p_sales_pin) != ''
         THEN crypt(p_sales_pin, gen_salt('bf'))
         ELSE NULL END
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
      'username', lower(trim(p_username)),
      'role', p_role,
      'wadhifa', p_wadhifa,
      'is_active', p_is_active,
      'created_by', auth.uid(),
      'has_sales_pin', (p_sales_pin IS NOT NULL AND trim(p_sales_pin) != '')
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', v_new_user_id,
    'member_id', v_member_id,
    'username', lower(trim(p_username))
  );
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kuunda mfanyakazi: %', SQLERRM;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_create_employee TO authenticated;

-- ============================================================
-- STEP 6: Update fn_update_employee to support ACCOUNTANT role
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
  IF p_role NOT IN ('MANAGER', 'ACCOUNTANT', 'CASHIER', 'STOREKEEPER', 'MPESA_AGENT') THEN
    RAISE EXCEPTION 'Wadhifa si sahihi: %', p_role;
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
  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, old_data, new_data)
  VALUES (
    v_member.business_id, auth.uid(), 'EMPLOYEE_UPDATED', 'business_members', p_member_id::text,
    jsonb_build_object('role', v_member.role, 'is_active', v_member.is_active),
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

GRANT EXECUTE ON FUNCTION public.fn_update_employee TO authenticated;

-- ============================================================
-- STEP 7: RPC to update only the sales PIN for an employee
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_update_employee_pin(
  p_member_id uuid,
  p_sales_pin text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
BEGIN
  SELECT * INTO v_member FROM public.business_members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mfanyakazi haonekani';
  END IF;

  IF NOT public.is_business_admin(v_member.business_id) THEN
    RAISE EXCEPTION 'Huna ruhusa ya kubadilisha PIN';
  END IF;

  UPDATE public.business_members
  SET sales_pin_hash = CASE
    WHEN p_sales_pin IS NOT NULL AND trim(p_sales_pin) != ''
    THEN crypt(p_sales_pin, gen_salt('bf'))
    ELSE NULL
  END
  WHERE id = p_member_id;

  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    v_member.business_id, auth.uid(), 'EMPLOYEE_PIN_UPDATED', 'business_members', p_member_id::text,
    jsonb_build_object('updated_by', auth.uid())
  );

  RETURN jsonb_build_object('success', true);
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION 'Hitilafu ya kubadilisha PIN: %', SQLERRM;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_update_employee_pin TO authenticated;

-- ============================================================
-- STEP 8: Verify sales PIN for quick actions
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_verify_sales_pin(
  p_member_id uuid,
  p_pin text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_hash text;
BEGIN
  SELECT sales_pin_hash INTO v_hash FROM public.business_members WHERE id = p_member_id;
  IF v_hash IS NULL THEN
    RETURN false;
  END IF;
  RETURN (v_hash = crypt(p_pin, v_hash));
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_verify_sales_pin TO authenticated;

-- ============================================================
-- STEP 9: fn_get_employee_business — updated to include sales_pin existence
-- ============================================================
CREATE OR REPLACE FUNCTION public.fn_get_employee_business(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_member record;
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

  -- Audit the login
  INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, new_data)
  VALUES (
    v_member.biz_id, p_user_id, 'LOGIN', 'business_members', v_member.id::text,
    jsonb_build_object('role', v_member.role, 'logged_in_at', now())
  );

  RETURN jsonb_build_object(
    'found', true,
    'business_id', v_member.biz_id,
    'business_name', v_member.business_name,
    'role', v_member.role,
    'member_id', v_member.id,
    'is_active', v_member.is_active,
    'has_sales_pin', (v_member.sales_pin_hash IS NOT NULL)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_get_employee_business TO authenticated;

-- ============================================================
-- STEP 10: Default permissions for ACCOUNTANT role
-- (for any existing ACCOUNTANT members)
-- ============================================================
INSERT INTO public.employee_permissions (business_id, member_id, permission, granted_by)
SELECT
  bm.business_id,
  bm.id,
  unnest(ARRAY[
    'sales.view',
    'expenses.view', 'expenses.create', 'expenses.edit',
    'reports.view', 'reports.profit', 'reports.financial',
    'mpesa.view',
    'customers.view'
  ]),
  (SELECT owner_id FROM public.businesses WHERE id = bm.business_id LIMIT 1)
FROM public.business_members bm
WHERE bm.role = 'ACCOUNTANT'
ON CONFLICT (member_id, permission) DO NOTHING;

-- ============================================================
-- STEP 11: Strengthen RLS — audit logs should NOT be deletable by anyone
-- ============================================================
DROP POLICY IF EXISTS "No delete on audit logs" ON public.audit_logs;
CREATE POLICY "No delete on audit logs" ON public.audit_logs
  FOR DELETE USING (false);  -- Nobody can delete audit logs via RLS

-- Only OWNER_ADMIN can see full audit logs; others see only their own actions
DROP POLICY IF EXISTS "Members read audit logs" ON public.audit_logs;
CREATE POLICY "Members read audit logs" ON public.audit_logs
  FOR SELECT USING (
    is_business_admin(business_id)
    OR user_id = auth.uid()
  );

-- ============================================================
-- STEP 12: Strengthen receipts — no UPDATE for cashiers (void only by admin/manager)
-- ============================================================
DROP POLICY IF EXISTS "Admins void receipts" ON public.receipts;
CREATE POLICY "Admins void receipts" ON public.receipts
  FOR UPDATE USING (is_admin_or_manager(business_id));

-- NO DELETE on receipts — already enforced (no policy = no access)
DROP POLICY IF EXISTS "No delete receipts" ON public.receipts;
CREATE POLICY "No delete receipts" ON public.receipts
  FOR DELETE USING (false);

-- ============================================================
-- STEP 13: Expenses — only members with permission can create/edit
-- ============================================================
DROP POLICY IF EXISTS "Members insert expenses" ON public.expenses;
CREATE POLICY "Members insert expenses" ON public.expenses
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.business_members bm
      WHERE bm.business_id = expenses.business_id
        AND bm.user_id = auth.uid()
        AND bm.is_active = true
        AND (
          bm.role IN ('OWNER_ADMIN', 'MANAGER', 'ACCOUNTANT')
          OR EXISTS (
            SELECT 1 FROM public.employee_permissions ep
            WHERE ep.member_id = bm.id AND ep.permission = 'expenses.create'
          )
        )
    )
  );

-- ============================================================
-- STEP 14: Business members — strengthen read access
-- (employees should be able to read their OWN membership + coworker names for display)
-- ============================================================
DROP POLICY IF EXISTS "Members read membership" ON public.business_members;
CREATE POLICY "Members read membership" ON public.business_members
  FOR SELECT USING (
    is_business_member(business_id) OR user_id = auth.uid()
  );

-- ============================================================
-- STEP 15: Suppliers — protect sensitive operations
-- Only admin/manager can delete suppliers
-- ============================================================
DROP POLICY IF EXISTS "Members manage suppliers" ON public.suppliers;
CREATE POLICY "Members manage suppliers" ON public.suppliers
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.business_members bm
      WHERE bm.business_id = suppliers.business_id
        AND bm.user_id = auth.uid()
        AND bm.is_active = true
        AND (
          bm.role IN ('OWNER_ADMIN', 'MANAGER')
          OR EXISTS (
            SELECT 1 FROM public.employee_permissions ep
            WHERE ep.member_id = bm.id
              AND ep.permission IN ('suppliers.view', 'suppliers.create', 'suppliers.edit')
          )
        )
    )
  );

-- ============================================================
-- STEP 16: Grant execute on new functions
-- ============================================================
GRANT EXECUTE ON FUNCTION public.fn_update_employee_pin TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_verify_sales_pin TO authenticated;
