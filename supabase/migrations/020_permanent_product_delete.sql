-- Sales and transfer history keep their own text. The product row can be removed.
alter table public.stock_transfer_items
  add column if not exists product_name text;

update public.stock_transfer_items as item
set product_name = product.name
from public.products as product
where product.id = item.product_id
  and item.product_name is null;

alter table public.receipt_items drop constraint if exists receipt_items_product_id_fkey;
alter table public.receipt_items alter column product_id drop not null;
alter table public.receipt_items
  add constraint receipt_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;

alter table public.stock_transfer_items drop constraint if exists stock_transfer_items_product_id_fkey;
alter table public.stock_transfer_items alter column product_id drop not null;
alter table public.stock_transfer_items
  add constraint stock_transfer_items_product_id_fkey
  foreign key (product_id) references public.products(id) on delete set null;
