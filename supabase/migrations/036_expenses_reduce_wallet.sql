-- Recorded expenses reduce sales cash and the branch wallet, matching the monthly profit reduction.

create or replace function public.fn_branch_cash_sales(p_branch_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select sum(ri.line_total)
    from public.receipt_items ri
    join public.receipts r on r.id = ri.receipt_id
    where r.branch_id = p_branch_id
      and r.status = 'COMPLETED'
      and public.is_business_member(r.business_id)
  ), 0)
  - coalesce((
    select sum(
      case
        when r.payment_method = 'DENI' then coalesce(nullif(r.deni_amount, 0), r.total)
        else coalesce(r.deni_amount, 0)
      end
    )
    from public.receipts r
    where r.branch_id = p_branch_id
      and r.status = 'COMPLETED'
      and public.is_business_member(r.business_id)
  ), 0)
  + coalesce((
    select sum(w.amount)
    from public.wallet_entries w
    where w.branch_id = p_branch_id
      and w.kind = 'DEBT_PAYMENT'
      and public.is_business_member(w.business_id)
  ), 0)
  - coalesce((
    select sum(e.amount)
    from public.expenses e
    join public.branches b on b.id = e.branch_id
    where e.branch_id = p_branch_id
      and public.is_business_member(b.business_id)
  ), 0);
$$;

revoke all on function public.fn_branch_cash_sales(uuid) from public;
grant execute on function public.fn_branch_cash_sales(uuid) to authenticated;
