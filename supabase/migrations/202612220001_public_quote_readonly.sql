-- Read-only public quote lookup for the printed QR.
-- Run this migration in Supabase SQL Editor.
create or replace function public.get_public_quote(p_quote_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'quote', jsonb_build_object(
      'id', q.id,
      'quote_no', q.quote_no,
      'vehicle_id', q.vehicle_id,
      'customer_name', q.customer_name,
      'customer_phone', q.customer_phone,
      'subtotal', q.subtotal,
      'discount', q.discount,
      'tax', q.tax,
      'total', q.total,
      'notes', q.notes,
      'created_at', q.created_at
    ),
    'vehicle', (
      select jsonb_build_object(
        'plate', v.plate,
        'vin', v.vin,
        'make', v.make,
        'model', v.model,
        'model_year', v.model_year,
        'engine', v.engine
      )
      from public.admin_vehicles v
      where v.id = q.vehicle_id
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_type', i.item_type,
        'code', i.code,
        'description', i.description,
        'quantity', i.quantity,
        'unit_price', i.unit_price,
        'line_total', i.line_total
      ) order by i.created_at)
      from public.admin_quote_items i
      where i.quote_id = q.id
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'public_url', p.public_url,
        'file_name', p.file_name
      ) order by p.created_at)
      from public.quote_vehicle_photos p
      where p.quote_id = q.id
        and p.public_url like 'https://%'
    ), '[]'::jsonb)
  )
  from public.admin_quotes q
  where q.id = p_quote_id
  limit 1;
$$;

revoke all on function public.get_public_quote(uuid) from public;
grant execute on function public.get_public_quote(uuid) to anon, authenticated;
