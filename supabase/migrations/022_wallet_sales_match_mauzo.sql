-- Wallet sales money follows the same saved receipt lines shown in Mauzo,
-- including credit sales and the product amounts on discounted receipts.
create or replace function public.fn_branch_cash_sales(p_branch_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(ri.line_total), 0)
  from public.receipt_items ri
  join public.receipts r on r.id = ri.receipt_id
  where r.branch_id = p_branch_id
    and r.status = 'COMPLETED'
    and public.is_business_member(r.business_id);
$$;
