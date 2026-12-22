-- صلاحيات إدارة الموظفين: نفّذ مرة واحدة في Supabase SQL Editor
alter table public.staff_profiles add column if not exists permissions jsonb not null default '{}'::jsonb;
-- تعتمد على الأعمدة الموجودة في staff_profiles: user_id, full_name, role, active.
create or replace function public.is_active_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_profiles
    where user_id = auth.uid() and active = true and role = 'manager'
  );
$$;
revoke all on function public.is_active_manager() from public;
grant execute on function public.is_active_manager() to authenticated;

alter table public.staff_profiles enable row level security;
drop policy if exists "manager read staff profiles" on public.staff_profiles;
create policy "manager read staff profiles" on public.staff_profiles
for select to authenticated using (public.is_active_manager());
drop policy if exists "manager insert staff profiles" on public.staff_profiles;
create policy "manager insert staff profiles" on public.staff_profiles
for insert to authenticated with check (public.is_active_manager());
drop policy if exists "manager update staff profiles" on public.staff_profiles;
create policy "manager update staff profiles" on public.staff_profiles
for update to authenticated using (public.is_active_manager()) with check (public.is_active_manager());
drop policy if exists "manager delete staff profiles" on public.staff_profiles;
create policy "manager delete staff profiles" on public.staff_profiles
for delete to authenticated using (public.is_active_manager());

-- صلاحيات رفع الصور من رابط QR مؤقت، وإدارة الرموز من حسابات الموظفين النشطة.
drop policy if exists "staff manage photo tokens" on public.vehicle_photo_upload_tokens;
create policy "staff manage photo tokens" on public.vehicle_photo_upload_tokens
for all to authenticated using (exists(select 1 from public.staff_profiles p where p.user_id=auth.uid() and p.active=true))
with check (exists(select 1 from public.staff_profiles p where p.user_id=auth.uid() and p.active=true));
drop policy if exists "public read active photo token" on public.vehicle_photo_upload_tokens;
create policy "public read active photo token" on public.vehicle_photo_upload_tokens
for select to anon using (used_at is null and expires_at>now());
drop policy if exists "public mark photo token used" on public.vehicle_photo_upload_tokens;
create policy "public mark photo token used" on public.vehicle_photo_upload_tokens
for update to anon using (used_at is null and expires_at>now()) with check (used_at is not null);
drop policy if exists "public upload quote photo metadata" on public.quote_vehicle_photos;
create policy "public upload quote photo metadata" on public.quote_vehicle_photos
for insert to anon with check (upload_token is not null and exists(select 1 from public.vehicle_photo_upload_tokens t where t.token=upload_token and t.quote_id=quote_vehicle_photos.quote_id and t.used_at is null and t.expires_at>now()));
