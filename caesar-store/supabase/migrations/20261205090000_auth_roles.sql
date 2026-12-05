-- =============================================================
-- Auth, roles, dan hook JWT
-- Semua tabel role hanya bisa diakses server (RLS aktif, tanpa policy klien).
-- =============================================================

-- 1. Role (server-only)
create table if not exists public.user_roles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('admin', 'customer')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from anon, authenticated;

-- 2. Email admin pertama (server-only)
create table if not exists public.admin_emails (
  email    text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+$'),
  added_at timestamptz not null default now()
);
alter table public.admin_emails enable row level security;
revoke all on public.admin_emails from anon, authenticated;
insert into public.admin_emails (email) values ('akusky2298@gmail.com') on conflict do nothing;

-- 3. Migrasikan admin lama dari profiles.role (hanya bila kolom lama masih ada)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'
  ) then
    insert into public.user_roles (user_id, role)
    select p.id, 'admin' from public.profiles p where p.role = 'admin'
    on conflict (user_id) do nothing;
  end if;
end $$;

-- 4. Fallback admin pertama: hanya jika email sudah dikonfirmasi
insert into public.user_roles (user_id, role)
select u.id, 'admin'
from auth.users u
join public.admin_emails a on a.email = lower(u.email)
where u.email_confirmed_at is not null
on conflict (user_id) do nothing;

-- 5. Hook JWT: menambahkan claim user_role
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  uid uuid := (event->>'user_id')::uuid;
  claims jsonb := coalesce(event->'claims', '{}'::jsonb);
  is_admin boolean := false;
begin
  select exists (
    select 1 from public.user_roles r where r.user_id = uid and r.role = 'admin'
  ) into is_admin;

  if not is_admin then
    select exists (
      select 1 from auth.users u
      join public.admin_emails a on a.email = lower(u.email)
      where u.id = uid and u.email_confirmed_at is not null
    ) into is_admin;
  end if;

  claims := jsonb_set(claims, '{user_role}', to_jsonb(case when is_admin then 'admin' else 'customer' end));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;
grant select on public.user_roles, public.admin_emails to supabase_auth_admin;

-- 6. Profiles: username unik, kolom role dihapus, klien tidak bisa menulis role
alter table public.profiles add column if not exists username text;
update public.profiles p
set username = split_part(u.email, '@', 1)
from auth.users u
where u.id = p.id
  and p.username is null
  and split_part(u.email, '@', 1) ~ '^[a-z0-9_]{3,20}$'
  and not exists (select 1 from public.profiles x where x.username = split_part(u.email, '@', 1));
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_]{3,20}$');
create unique index if not exists profiles_username_key on public.profiles (username);

alter table public.profiles drop column if exists role;
revoke insert, update on public.profiles from anon, authenticated;
grant update (display_name, theme) on public.profiles to authenticated;

-- 7. Trigger profil dan role customer dibuat server-side saat user baru
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uname text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if uname = '' then
    uname := 'u' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  if uname !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'invalid_username' using errcode = '22023';
  end if;

  insert into public.profiles (id, display_name, username)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), uname), 80),
    uname
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- 8. Cek ketersediaan username (boleh diakses anon, tidak membocorkan data lain)
create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(candidate) ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles p where p.username = lower(candidate));
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- 9. Manajemen admin (hanya admin; setiap perubahan dicatat)
create or replace function public.admin_list()
returns table (user_id uuid, email text, username text, granted_at timestamptz)
language sql
stable
security definer
set search_path = public, auth
as $$
  select r.user_id, u.email::text, p.username, r.granted_at
  from public.user_roles r
  join auth.users u on u.id = r.user_id
  left join public.profiles p on p.id = r.user_id
  where r.role = 'admin' and is_admin();
$$;

create or replace function public.admin_grant(p_email text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare uid uuid;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  select u.id into uid
  from auth.users u
  where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null;
  if uid is null then raise exception 'user_not_found_or_unconfirmed'; end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (uid, 'admin', auth.uid())
  on conflict (user_id) do update set role = 'admin', granted_by = excluded.granted_by, granted_at = now();

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin.grant', 'user', uid::text, jsonb_build_object('email', lower(trim(p_email))));
end;
$$;

create or replace function public.admin_revoke(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare target_email text;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'cannot_remove_self'; end if;
  if (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'last_admin';
  end if;

  select lower(u.email) into target_email from auth.users u where u.id = p_user;
  delete from public.user_roles where user_id = p_user and role = 'admin';
  delete from public.admin_emails where email = target_email;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'admin.revoke', 'user', p_user::text, jsonb_build_object('email', target_email));
end;
$$;

revoke all on function public.admin_list() from public;
revoke all on function public.admin_grant(text) from public;
revoke all on function public.admin_revoke(uuid) from public;
grant execute on function public.admin_list() to authenticated;
grant execute on function public.admin_grant(text) to authenticated;
grant execute on function public.admin_revoke(uuid) to authenticated;
