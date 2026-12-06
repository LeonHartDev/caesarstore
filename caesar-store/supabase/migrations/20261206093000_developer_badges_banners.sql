-- Banner profil + badge identitas (Developer, Owner) + profil developer publik.
-- Catatan: perubahan ini juga sudah diterapkan ke project caesar-store.

-- 1. Banner profil (foto sampul) di samping avatar_url yang sudah ada.
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles drop constraint if exists profiles_banner_own_path;
alter table public.profiles add constraint profiles_banner_own_path
  check (banner_url is null or banner_url like ('https://virscqjtbesydsyudgrs.supabase.co/storage/v1/object/public/avatars/' || id::text || '/%')) not valid;
grant update (banner_url) on public.profiles to authenticated;

-- 2. Katalog badge. Tulis hanya lewat RPC admin, baca bebas untuk semua.
create table if not exists public.badges (
  id          text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  label       text not null check (char_length(label) between 1 and 40),
  description text,
  tone        text not null default 'default' check (tone in ('default', 'accent', 'gold', 'blue', 'green')),
  sort_order  integer not null default 100,
  created_at  timestamptz not null default now()
);
alter table public.badges enable row level security;
revoke insert, update, delete on public.badges from anon, authenticated;
grant select on public.badges to anon, authenticated;
drop policy if exists badges_public_read on public.badges;
create policy badges_public_read on public.badges for select to anon, authenticated using (true);

create table if not exists public.user_badges (
  user_id    uuid not null references auth.users(id) on delete cascade,
  badge_id   text not null references public.badges(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  primary key (user_id, badge_id)
);
alter table public.user_badges enable row level security;
revoke insert, update, delete on public.user_badges from anon, authenticated;
grant select on public.user_badges to anon, authenticated;
drop policy if exists user_badges_public_read on public.user_badges;
create policy user_badges_public_read on public.user_badges for select to anon, authenticated using (true);

insert into public.badges (id, label, description, tone, sort_order) values
  ('developer', 'Developer', 'Membangun dan merawat Caêsâr.', 'accent', 10),
  ('owner', 'Owner', 'Pemilik Caêsâr.', 'gold', 20)
on conflict (id) do update set label = excluded.label, description = excluded.description, tone = excluded.tone, sort_order = excluded.sort_order;

-- 3. Profil developer publik: hanya data tampilan, tanpa email.
create or replace function public.developer_profile()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with dev as (
    select ub.user_id
    from public.user_badges ub
    join public.badges bd on bd.id = ub.badge_id
    where bd.id in ('owner', 'developer')
    order by case bd.id when 'owner' then 0 else 1 end, ub.granted_at
    limit 1
  )
  select jsonb_build_object(
    'display_name', p.display_name,
    'username', p.username,
    'avatar_url', p.avatar_url,
    'banner_url', p.banner_url,
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object('id', bd.id, 'label', bd.label, 'tone', bd.tone) order by bd.sort_order)
      from public.user_badges ub
      join public.badges bd on bd.id = ub.badge_id
      where ub.user_id = dev.user_id
    ), '[]'::jsonb)
  )
  from dev
  left join public.profiles p on p.id = dev.user_id;
$$;
revoke all on function public.developer_profile() from public;
grant execute on function public.developer_profile() to anon, authenticated;

-- 4. Manajemen badge untuk admin (panel /admin/badge).
create or replace function public.admin_badge_list()
returns table(user_id uuid, email text, display_name text, username text, badges jsonb)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text, p.display_name, p.username,
    coalesce(jsonb_agg(jsonb_build_object('id', bd.id, 'label', bd.label, 'tone', bd.tone) order by bd.sort_order), '[]'::jsonb)
  from auth.users u
  join public.user_badges ub on ub.user_id = u.id
  join public.badges bd on bd.id = ub.badge_id
  left join public.profiles p on p.id = u.id
  where public.is_admin()
  group by u.id, u.email, p.display_name, p.username
  order by u.email;
$$;
revoke all on function public.admin_badge_list() from public;
grant execute on function public.admin_badge_list() to authenticated;

create or replace function public.admin_badge_grant(p_email text, p_badge text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid;
  badge_label text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  select b.label into badge_label from public.badges b where b.id = p_badge;
  if badge_label is null then raise exception 'unknown_badge'; end if;

  select u.id into uid
  from auth.users u
  where lower(u.email) = lower(trim(p_email)) and u.email_confirmed_at is not null;
  if uid is null then raise exception 'user_not_found_or_unconfirmed'; end if;

  insert into public.user_badges (user_id, badge_id, granted_by)
  values (uid, p_badge, auth.uid())
  on conflict (user_id, badge_id) do nothing;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'badge.grant', 'user', uid::text, jsonb_build_object('badge', p_badge, 'email', lower(trim(p_email))));
end;
$$;
revoke all on function public.admin_badge_grant(text, text) from public;
grant execute on function public.admin_badge_grant(text, text) to authenticated;

create or replace function public.admin_badge_revoke(p_user uuid, p_badge text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;

  delete from public.user_badges where user_id = p_user and badge_id = p_badge;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'badge.revoke', 'user', p_user::text, jsonb_build_object('badge', p_badge));
end;
$$;
revoke all on function public.admin_badge_revoke(uuid, text) from public;
grant execute on function public.admin_badge_revoke(uuid, text) to authenticated;

-- 5. Badge Developer + Owner untuk pemilik akun.
insert into public.user_badges (user_id, badge_id)
select u.id, b.id
from auth.users u
cross join (values ('developer'), ('owner')) as b(id)
where lower(u.email) = 'akusky2298@gmail.com'
on conflict (user_id, badge_id) do nothing;

-- 6. Hentikan ketergantungan pada Catbox: pakai aset lokal.
update public.site_settings
set value = value || jsonb_build_object('avatar_url', '/developer-pfp.jpg', 'banner_url', '/developer-banner.jpg', 'role', 'Developer & Owner'),
    updated_at = now()
where key = 'developer';
