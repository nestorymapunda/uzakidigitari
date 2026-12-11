-- ============================================================
-- UZA KIDIGITALI — Migration 004: Secure Public Verification RPC
-- ============================================================
-- This RPC is callable by unauthenticated (anon) users.
-- It intentionally returns ONLY the fields needed to prove authenticity:
-- business name, branch name, date, total, status, and line items.
-- It NEVER returns: customer phone, employee IDs, internal UUIDs,
-- verify_token, served_by, or any other PII.
-- ============================================================

create or replace function public.fn_verify_receipt(p_token text)
returns jsonb
language plpgsql
security definer
stable
as $$
declare
  v_receipt record;
  v_items jsonb;
begin
  select
    r.receipt_number,
    r.status,
    r.total,
    r.subtotal,
    r.discount,
    r.payment_method,
    r.cash_amount,
    r.mpesa_amount,
    r.deni_amount,
    r.created_at,
    b.name as business_name,
    br.name as branch_name
  into v_receipt
  from public.receipts r
  join public.businesses b on b.id = r.business_id
  join public.branches br on br.id = r.branch_id
  where r.verify_token = p_token
  limit 1;

  if not found then
    return null;
  end if;

  -- Get line items (product name, qty, price only — no internal IDs)
  select jsonb_agg(
    jsonb_build_object(
      'product_name', ri.product_name,
      'quantity', ri.quantity,
      'unit_price', ri.unit_price,
      'line_total', ri.line_total
    ) order by ri.id
  )
  into v_items
  from public.receipt_items ri
  join public.receipts r2 on r2.id = ri.receipt_id
  where r2.verify_token = p_token;

  return jsonb_build_object(
    'receipt_number', v_receipt.receipt_number,
    'status', v_receipt.status,
    'total', v_receipt.total,
    'subtotal', v_receipt.subtotal,
    'discount', v_receipt.discount,
    'payment_method', v_receipt.payment_method,
    'cash_amount', v_receipt.cash_amount,
    'mpesa_amount', v_receipt.mpesa_amount,
    'deni_amount', v_receipt.deni_amount,
    'created_at', v_receipt.created_at,
    'business_name', v_receipt.business_name,
    'branch_name', v_receipt.branch_name,
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

-- Grant anon access so the public verification page works without auth
grant execute on function public.fn_verify_receipt(text) to anon;
grant execute on function public.fn_verify_receipt(text) to authenticated;
