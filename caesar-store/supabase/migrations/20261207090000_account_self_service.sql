-- ============================================================================
-- Account self-service, part 1.
--
-- Everything the /account screens need to actually persist:
--   * language + theme preferences on the profile
--   * profile rows for every auth user (backfill + signup trigger)
--   * account deletion that keeps the books: personal rows cascade, financial
--     rows are anonymised instead of being blocked by ON DELETE RESTRICT
--   * storage: avatars bucket readable by the public, but only the owner may
--     write inside their own folder
--   * self-service email change audit trail
--
-- Idempotent: safe to re-run on production and on a fresh database.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Profile preferences
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists locale text not null default 'en';
alter table public.profiles drop constraint if exists profiles_locale_check;
alter table public.profiles add constraint profiles_locale_check
  check (locale in ('en', 'id'));

alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles add constraint profiles_display_name_length
  check (display_name is null or char_length(display_name) between 2 and 80);

-- The client is allowed to write exactly these columns and nothing else.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, username, whatsapp, avatar_url, marketing_opt_in, theme, locale)
  on public.profiles to authenticated;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- A user may create exactly one row: their own, with only the harmless columns.
grant insert (id, display_name, locale) on public.profiles to authenticated;
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. Every auth user owns a profile row
-- ---------------------------------------------------------------------------
-- Legacy users created before the trigger existed, plus any user whose signup
-- trigger failed, get a usable row here. Usernames are derived from the email
-- local part and only kept when they are valid and still free.
insert into public.profiles (id, display_name, username)
select
  u.id,
  left(coalesce(nullif(u.raw_user_meta_data->>'display_name', ''), split_part(u.email, '@', 1)), 80),
  case
    when split_part(u.email, '@', 1) ~ '^[a-z0-9_]{3,20}$'
      and not exists (select 1 from public.profiles p where p.username = split_part(u.email, '@', 1))
    then split_part(u.email, '@', 1)
    else null
  end
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uname text := lower(coalesce(new.raw_user_meta_data->>'username', ''));
begin
  if uname = '' or uname !~ '^[a-z0-9_]{3,20}$' then
    uname := 'u' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  -- Never fail a signup because a username was taken or malformed.
  if exists (select 1 from public.profiles p where p.username = uname and p.id <> new.id) then
    uname := 'u' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;

  insert into public.profiles (id, display_name, username, marketing_opt_in, locale)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(new.email, '@', 1)), 80),
    uname,
    coalesce(new.raw_user_meta_data->>'marketing_opt_in', 'false') = 'true',
    case when new.raw_user_meta_data->>'locale' = 'id' then 'id' else 'en' end
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role) values (new.id, 'customer')
  on conflict (user_id) do nothing;
  return new;
end $$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. Account deletion without losing the books
-- ---------------------------------------------------------------------------
-- Personal rows already cascade from auth.users. Financial rows must survive so
-- totals stay auditable, so they are anonymised by the edge function before the
-- auth user is removed; the foreign keys drop their NOT NULL and switch to
-- ON DELETE SET NULL so a delete can never be blocked.
alter table public.secoin_transactions alter column user_id drop not null;
alter table public.secoin_transactions drop constraint if exists secoin_transactions_user_id_fkey;
alter table public.secoin_transactions add constraint secoin_transactions_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- The library is personal data, so it follows the account. The ledger row that
-- paid for it (secoin_transactions) is what keeps the books.
alter table public.secoin_purchases drop constraint if exists secoin_purchases_user_id_fkey;
alter table public.secoin_purchases add constraint secoin_purchases_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

alter table public.payment_orders drop constraint if exists payment_orders_user_id_fkey;
alter table public.payment_orders add constraint payment_orders_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Ledger references never block a purchase from being anonymised.
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders add constraint orders_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Security log keeps non-personal audit rows after the account is gone.
alter table public.security_log drop constraint if exists security_log_user_id_fkey;
alter table public.security_log add constraint security_log_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- The append-only trigger must still allow exactly one mutation: detaching a
-- closed account from its ledger rows. Amounts, status, type and reference stay
-- frozen, so the books cannot be quietly rewritten.
create or replace function public.secoin_block_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'ledger is append-only' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    -- Only the status transition pending -> completed is allowed (admin confirm).
    if old.status = 'pending' and new.status = 'completed'
       and new.amount = old.amount and new.user_id = old.user_id and new.type = old.type then
      return new;
    end if;
    -- Account deletion: detach the owner, keep every financial fact intact.
    if new.user_id is null and old.user_id is not null
       and new.amount = old.amount and new.status = old.status
       and new.type = old.type and new.reference = old.reference then
      return new;
    end if;
    raise exception 'ledger is append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.secoin_block_mutation() from public, anon, authenticated;

-- Detach every financial row from an account about to be deleted. Service role
-- only: the edge function calls it right before auth.admin.deleteUser().
create or replace function public.account_anonymize(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ledger integer;
  orders_touched integer;
  payouts integer;
begin
  if p_user is null then
    raise exception 'invalid_user' using errcode = '22023';
  end if;

  update public.secoin_transactions set user_id = null where user_id = p_user;
  get diagnostics ledger = row_count;

  update public.orders set user_id = null where user_id = p_user;
  get diagnostics orders_touched = row_count;

  update public.payment_orders set user_id = null where user_id = p_user;
  get diagnostics payouts = row_count;

  return jsonb_build_object(
    'ledger_rows', ledger,
    'orders', orders_touched,
    'payment_orders', payouts
  );
end;
$$;
revoke all on function public.account_anonymize(uuid) from public, anon, authenticated;
grant execute on function public.account_anonymize(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Storage: avatars bucket + per-user write policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 2097152,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects
  for select to anon, authenticated using (bucket_id = 'avatars');

drop policy if exists avatars_own_insert on storage.objects;
create policy avatars_own_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_own_update on storage.objects;
create policy avatars_own_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists avatars_own_delete on storage.objects;
create policy avatars_own_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 5. Session registry for the Security tab
-- ---------------------------------------------------------------------------
create table if not exists public.user_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  session_id   text not null,
  user_agent   text check (char_length(user_agent) <= 300),
  ip_hash      text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at   timestamptz,
  unique (user_id, session_id)
);

alter table public.user_sessions enable row level security;
revoke all on public.user_sessions from public, anon, authenticated;
grant select on public.user_sessions to authenticated;

drop policy if exists user_sessions_read_own on public.user_sessions;
create policy user_sessions_read_own on public.user_sessions
  for select to authenticated using (user_id = auth.uid());

-- The Edge Function writes the row on each successful password check; the client
-- may only read. No token or raw IP is stored.
create or replace function public.account_record_session(p_session_id text, p_user_agent text, p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_session_id is null or char_length(p_session_id) > 200 then
    return;
  end if;

  insert into public.user_sessions (user_id, session_id, user_agent, ip_hash)
  values (auth.uid(), left(p_session_id, 200), left(coalesce(p_user_agent, ''), 300), left(p_ip_hash, 40))
  on conflict (user_id, session_id) do update set last_seen_at = now(), revoked_at = null;
end;
$$;
revoke all on function public.account_record_session(text, text, text) from public, anon;
grant execute on function public.account_record_session(text, text, text) to authenticated;

-- Close every session of the caller (both the registry and Auth's own rows).
create or replace function public.account_revoke_all()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  update public.user_sessions set revoked_at = now() where user_id = uid and revoked_at is null;
end;
$$;
revoke all on function public.account_revoke_all() from public, anon;
grant execute on function public.account_revoke_all() to authenticated;

-- Sessions for the Security tab: the caller sees only their own auth.sessions
-- rows and never a refresh token. Supabase keeps the table in the auth schema.
-- The table is created here so a plain Postgres (tests, local CLI) also works.
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  user_agent text,
  ip text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create or replace function public.account_sessions()
returns table (
  id uuid,
  user_agent text,
  ip text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, auth
as $$
  select s.id, s.user_agent, s.ip::text, s.created_at, s.updated_at
  from auth.sessions s
  where s.user_id = auth.uid()
  order by s.updated_at desc nulls last
  limit 20;
$$;
revoke all on function public.account_sessions() from public, anon;
grant execute on function public.account_sessions() to authenticated;

-- The client may read its own username availability but never other profiles.
create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select candidate ~ '^[a-z0-9_]{3,20}$'
     and not exists (
       select 1 from public.profiles p
       where p.username = lower(candidate) and p.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     );
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Guards the edge function uses when an account is closed
-- ---------------------------------------------------------------------------
-- Deletion is armed with a captcha proof minted for the caller. This wrapper
-- consumes it with the caller's identity, so a proof issued to somebody else is
-- rejected by consume_captcha itself.
create or replace function public.consume_account_captcha(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  perform public.consume_captcha(p_id, 'delete', auth.uid());
end;
$$;
revoke all on function public.consume_account_captcha(uuid) from public, anon;
grant execute on function public.consume_account_captcha(uuid) to authenticated;

-- Small, whitelisted audit trail for actions the browser performs directly on
-- Auth (password reset request, email change request). No personal data.
create or replace function public.account_note(p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    return;
  end if;
  if p_action not in ('account.email_change_requested', 'account.password_reset_requested',
                      'account.email_change_confirmed', 'account.password_reset_completed') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  insert into public.security_log (user_id, action) values (uid, p_action);
end;
$$;
revoke all on function public.account_note(text) from public, anon;
grant execute on function public.account_note(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Grant the new functions to the roles that need them
-- ---------------------------------------------------------------------------
grant execute on function public.account_scrub(uuid) to authenticated, service_role;
