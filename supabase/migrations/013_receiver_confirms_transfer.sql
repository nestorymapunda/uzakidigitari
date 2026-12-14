create or replace function public.fn_guard_transfer_receiver()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'RECEIVED' and old.status is distinct from 'RECEIVED' and auth.uid() = new.requested_by then
    raise exception 'Hatua ya mwisho inafanywa na mpokeaji tu, si mtumaji';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_transfer_receiver on public.stock_transfers;
create trigger trg_guard_transfer_receiver
  before update of status on public.stock_transfers
  for each row
  execute function public.fn_guard_transfer_receiver();
