-- Allow active staff to delete quotations and their line items from the archive.
-- This also enables the existing save-rollback cleanup paths.
drop policy if exists admin_quotes_staff_delete on public.admin_quotes;
create policy admin_quotes_staff_delete
on public.admin_quotes
for delete to authenticated
using (public.is_staff());

drop policy if exists quote_items_staff_delete on public.admin_quote_items;
create policy quote_items_staff_delete
on public.admin_quote_items
for delete to authenticated
using (public.is_staff());
