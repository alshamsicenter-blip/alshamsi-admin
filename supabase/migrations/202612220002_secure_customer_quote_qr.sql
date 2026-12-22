-- Secure, revocable, read-only customer QR links for saved quotations.
create table if not exists public.public_quote_tokens (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.admin_quotes(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

alter table public.public_quote_tokens enable row level security;
revoke all on public.public_quote_tokens from anon, public, authenticated;
grant insert on public.public_quote_tokens to authenticated;
drop policy if exists public_quote_tokens_staff_insert on public.public_quote_tokens;
create policy public_quote_tokens_staff_insert
on public.public_quote_tokens
for insert to authenticated
with check (public.is_staff() and created_by = auth.uid());

create or replace function public.get_public_quote(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'quote', jsonb_build_object(
      'quote_no', q.quote_no,
      'created_at', q.created_at,
      'subtotal', q.subtotal,
      'discount', q.discount,
      'tax', q.tax,
      'total', q.total
    ),
    'vehicle', (
      select jsonb_build_object(
        'make', v.make,
        'model', v.model,
        'model_year', v.model_year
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
      ) order by i.created_at, i.id)
      from public.admin_quote_items i
      where i.quote_id = q.id
    ), '[]'::jsonb)
  )
  from public.public_quote_tokens t
  join public.admin_quotes q on q.id = t.quote_id
  where t.token_hash = encode(extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256'), 'hex')
    and t.revoked_at is null
    and q.voided_at is null
  limit 1;
$$;

revoke all on function public.get_public_quote(text) from public;
grant execute on function public.get_public_quote(text) to anon, authenticated;
