-- Profil akun: hak update terbatas pada kolom yang aman; role tetap di user_roles.
alter table public.profiles add column if not exists whatsapp text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists marketing_opt_in boolean not null default false;
alter table public.profiles drop constraint if exists profiles_whatsapp_format;
alter table public.profiles add constraint profiles_whatsapp_format check (whatsapp is null or whatsapp = '' or whatsapp ~ '^(\+62|62|0)8[0-9]{8,11}$') not valid;
alter table public.profiles drop constraint if exists profiles_avatar_own_path;
alter table public.profiles add constraint profiles_avatar_own_path check (avatar_url is null or avatar_url like ('https://virscqjtbesydsyudgrs.supabase.co/storage/v1/object/public/avatars/' || id::text || '/%')) not valid;
revoke insert, update on public.profiles from anon, authenticated;
grant update (display_name, username, whatsapp, avatar_url, marketing_opt_in, theme) on public.profiles to authenticated;
drop policy if exists profiles_insert_own on public.profiles;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'avatars');
drop policy if exists avatars_own_insert on storage.objects;
create policy avatars_own_insert on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_own_delete on storage.objects;
create policy avatars_own_delete on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
-- Persist the opt-in supplied during registration, without trusting metadata for roles.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare uname text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if uname = '' then uname := 'u' || substr(replace(new.id::text, '-', ''), 1, 12); end if;
  if uname !~ '^[a-z0-9_]{3,20}$' then raise exception 'invalid_username' using errcode = '22023'; end if;
  insert into public.profiles (id, display_name, username, marketing_opt_in)
    values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), uname), 80), uname, coalesce(new.raw_user_meta_data->>'marketing_opt_in', 'false') = 'true') on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'customer') on conflict (user_id) do nothing;
  return new;
end $$;
