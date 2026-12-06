-- ============================================================================
-- Account self-service, part 2: deletion with an undo window.
--
-- The Security tab promises "delete now, undo within 15 minutes". Deleting the
-- auth user immediately would make that impossible, so the request is queued:
--   * request_account_deletion() is called by the edge function after the caller
--     proved the password and captcha. It locks the account, scrubs the visible
--     profile, and returns the user's own email + an id.
--   * purge_due_account_deletions() runs on a schedule (pg_cron when available),
--     anonymises the financial rows and removes the auth user. Users with a
--     non-zero balance are skipped and reported so support can refund first.
--   * undo is a plain JWT-authenticated call, so it works on any device.
-- ============================================================================

create table if not exists public.account_deletions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null unique references auth.users(id) on delete cascade,
  email        text not null,
  requested_at timestamptz not null default now(),
  delete_after timestamptz not null default (now() + interval '15 minutes'),
  status       text not null default 'pending' check (status in ('pending', 'cancelled', 'deleted', 'blocked')),
  last_error   text
);

alter table public.account_deletions enable row level security;
revoke all on public.account_deletions from public, anon, authenticated;

create index if not exists account_deletions_due on public.account_deletions(delete_after)
  where status = 'pending';

-- ---------------------------------------------------------------------------
-- Request / undo
-- ---------------------------------------------------------------------------
create or replace function public.request_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  mail text;
  row public.account_deletions%rowtype;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select email into mail from auth.users where id = uid;
  if mail is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  insert into public.account_deletions (user_id, email)
  values (uid, mail)
  on conflict (user_id) do update
    set email = excluded.email,
        requested_at = now(),
        delete_after = now() + interval '15 minutes',
        status = 'pending',
        last_error = null
  returning * into row;

  -- Make the account visibly locked right away.
  update public.profiles
    set display_name = 'Deleting account', username = null, whatsapp = null,
        avatar_url = null, marketing_opt_in = false
    where id = uid;

  update public.user_sessions set revoked_at = now() where user_id = uid and revoked_at is null;

  insert into public.security_log (user_id, action)
  values (uid, 'account.delete.request');

  return jsonb_build_object(
    'scheduled_for', row.delete_after,
    'email', row.email
  );
end;
$$;
revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

create or replace function public.cancel_account_deletion()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  update public.account_deletions
    set status = 'cancelled'
    where user_id = uid and status = 'pending';
  if not found then
    return false;
  end if;
  insert into public.security_log (user_id, action) values (uid, 'account.delete.cancelled');
  return true;
end;
$$;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.cancel_account_deletion() to authenticated;

-- Does the caller have a deletion pending? Drives the banner on every page.
create or replace function public.account_deletion_state()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object(
       'pending', true,
       'delete_after', d.delete_after,
       'status', d.status
     )
     from public.account_deletions d
     where d.user_id = auth.uid() and d.status = 'pending'),
    '{"pending": false}'::jsonb
  );
$$;
revoke all on function public.account_deletion_state() from public, anon;
grant execute on function public.account_deletion_state() to authenticated;

-- ---------------------------------------------------------------------------
-- Withdrawal: what a queued account still owns
-- ---------------------------------------------------------------------------
create or replace function public.account_withdrawable()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (select auth.uid() as uid)
  select jsonb_build_object(
    'secoin_balance', coalesce((
      select sum(t.amount) from public.secoin_transactions t, me
      where t.user_id = me.uid and t.status = 'completed'
    ), 0),
    'purchases', coalesce((
      select count(*) from public.secoin_purchases p, me where p.user_id = me.uid
    ), 0),
    'pending_topups', coalesce((
      select count(*) from public.payment_orders o, me
      where o.user_id = me.uid and o.status = 'pending'
    ), 0)
  );
$$;
revoke all on function public.account_withdrawable() from public, anon;
grant execute on function public.account_withdrawable() to authenticated;

-- ---------------------------------------------------------------------------
-- Worker: finish what the undo window expired
-- ---------------------------------------------------------------------------
create or replace function public.purge_due_account_deletions(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row record;
  bal bigint;
  done integer := 0;
  blocked integer := 0;
begin
  for row in
    select d.id, d.user_id, d.email
    from public.account_deletions d
    where d.status = 'pending' and d.delete_after <= now()
    order by d.delete_after
    limit least(coalesce(p_limit, 20), 100)
    for update skip locked
  loop
    select coalesce(sum(amount), 0) into bal
    from public.secoin_transactions
    where user_id = row.user_id and status = 'completed';

    if bal <> 0 then
      update public.account_deletions
        set status = 'blocked',
            last_error = 'balance_not_zero:' || bal::text
        where id = row.id;
      blocked := blocked + 1;
      continue;
    end if;

    perform public.account_anonymize(row.user_id);

    delete from auth.users where id = row.user_id;

    update public.account_deletions set status = 'deleted' where id = row.id;
    insert into public.security_log (action, detail)
    values ('account.deleted', jsonb_build_object('request_id', row.id));
    done := done + 1;
  end loop;

  return jsonb_build_object('deleted', done, 'blocked', blocked);
end;
$$;
revoke all on function public.purge_due_account_deletions(integer) from public, anon, authenticated;
grant execute on function public.purge_due_account_deletions(integer) to service_role;

-- Run every five minutes when pg_cron is available (Supabase has it on by
-- default). The worker is idempotent, so a missing schedule only delays cleanup.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('caesar-account-deletions')
      where exists (select 1 from cron.job where jobname = 'caesar-account-deletions');
    perform cron.schedule(
      'caesar-account-deletions',
      '*/5 * * * *',
      $job$select public.purge_due_account_deletions(20);$job$
    );
  end if;
exception when others then
  raise notice 'cron schedule skipped: %', sqlerrm;
end $$;
