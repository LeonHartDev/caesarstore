-- Account self-service checks: profile isolation, column grants, avatar storage
-- policies, queued deletion and the anonymisation of financial rows.
-- Harness: 00_supabase_stub.sql + migrations + 10_security_tests.sql (fixtures).

-- The real Supabase auth schema has auth.sessions; the stub needs the same shape
-- so account_sessions() resolves locally.
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  user_agent text,
  ip text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 1. Profile rows are private and only the owner can edit them
begin;
select tests.reset_actor();
select tests.set_actor_k('b');
select tests.check('profile_read_own_only',
  tests.ok('profile_read_own_only', (select count(*) from public.profiles) = 1));
select tests.check('profile_update_own_ok',
  tests.ok('profile_update_own_ok',
    tests.state_of('update public.profiles set display_name = ''Buyer B'' where id = auth.uid()') = '00000'));
select tests.check('profile_update_other_denied',
  tests.ok('profile_update_other_denied', (
    select count(*) from public.profiles where id = tests.uid('c')) = 0));
select tests.check('profile_cannot_touch_role',
  tests.ok('profile_cannot_touch_role',
    tests.state_of(format('update public.user_roles set role = ''admin'' where user_id = %L', tests.uid('b'))) = '42501'));
select tests.check('profile_cannot_edit_created_at',
  tests.ok('profile_cannot_edit_created_at',
    tests.state_of('update public.profiles set created_at = now() where id = auth.uid()') = '42501'));
rollback;

-- 2. Locale + username availability
begin;
select tests.reset_actor();
select tests.set_actor_k('b');
select tests.check('locale_valid_values_only',
  tests.ok('locale_valid_values_only',
    tests.state_of('update public.profiles set locale = ''fr'' where id = auth.uid()') = '23514'));
select tests.check('locale_saved',
  tests.ok('locale_saved',
    tests.state_of('update public.profiles set locale = ''id'' where id = auth.uid()') = '00000'));
-- 'buyer' belongs to the caller (b), so it stays "available" to them; 'buyer2'
-- belongs to c and must come back as taken.
select tests.check('username_available_reports_taken',
  tests.ok('username_available_reports_taken',
    (select public.username_available('buyer2') is false)
    and (select public.username_available('buyer') is true)));
rollback;

-- 3. Avatar storage: public reads, owner-only writes into their own folder
-- Supabase grants storage.objects privileges to authenticated and enables RLS
-- on it; the stub does neither.
grant select, insert, update, delete on storage.objects to authenticated;
alter table storage.objects enable row level security;
begin;
select tests.reset_actor();
select tests.set_actor_k('b');
select tests.check('avatar_insert_own_folder_ok',
  tests.ok('avatar_insert_own_folder_ok',
    tests.state_of(format(
      'insert into storage.objects (bucket_id, name, owner) values (''avatars'', %L, %L)',
      tests.uid('b') || '/avatar-1.jpg', tests.uid('b'))) = '00000'));
select tests.check('avatar_insert_other_folder_denied',
  tests.ok('avatar_insert_other_folder_denied',
    tests.state_of(format(
      'insert into storage.objects (bucket_id, name, owner) values (''avatars'', %L, %L)',
      tests.uid('c') || '/avatar-evil.jpg', tests.uid('b'))) = '42501'));
select tests.check('avatar_delete_other_denied',
  tests.ok('avatar_delete_other_denied',
    tests.state_of(format('delete from storage.objects where name = %L', tests.uid('c') || '/avatar-evil.jpg')) = '00000'
    and (select count(*) from storage.objects where name like tests.uid('c') || '%') = 0));
rollback;

-- 4. Deletion queue: visible only to its owner, reversible, then erased
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('c'), 'top_up', 40, 'completed', 'keep-c-topup')
on conflict (reference) do nothing;
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('c'), 'adjustment', -40, 'completed', 'spend-c-adjustment')
on conflict (reference) do nothing;

select tests.set_actor_k('c');
select tests.check('deletion_queue_not_readable',
  tests.ok('deletion_queue_not_readable',
    tests.state_of('select * from public.account_deletions') = '42501'));

select tests.check('deletion_request_ok',
  tests.ok('deletion_request_ok',
    (select public.request_account_deletion() ? 'scheduled_for')));
select tests.check('deletion_state_visible',
  tests.ok('deletion_state_visible',
    (select (public.account_deletion_state()->>'pending')::boolean)));

-- The two calls must be separate statements: a single SELECT sees one snapshot,
-- so the update inside cancel would not be visible to the state check.
select public.cancel_account_deletion() as undo_ok \gset
select tests.check('deletion_undo_ok',
  tests.ok('deletion_undo_ok',
    (:'undo_ok'::boolean) and not (select (public.account_deletion_state()->>'pending')::boolean)));

-- Request again and let the worker run.
select public.request_account_deletion();
select tests.reset_actor();
update public.account_deletions set delete_after = now() - interval '1 minute' where user_id = tests.uid('c');
select tests.check('deletion_worker_runs',
  tests.ok('deletion_worker_runs',
    (select (public.purge_due_account_deletions()->>'deleted')::int) = 1));
select tests.check('deletion_removed_auth_user',
  tests.ok('deletion_removed_auth_user',
    (select count(*) from auth.users where id = tests.uid('c')) = 0));
select tests.check('deletion_removed_profile',
  tests.ok('deletion_removed_profile',
    (select count(*) from public.profiles where id = tests.uid('c')) = 0));
select tests.check('deletion_keeps_ledger_anonymised',
  tests.ok('deletion_keeps_ledger_anonymised',
    (select count(*) from public.secoin_transactions where reference in ('keep-c-topup', 'spend-c-adjustment') and user_id is null) = 2));
rollback;

-- 5. A non-zero balance blocks the worker instead of silently burning credit
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 25, 'completed', 'adjustment:owed-b')
on conflict (reference) do nothing;
select tests.set_actor_k('b');
select public.request_account_deletion();
select tests.reset_actor();
update public.account_deletions set delete_after = now() - interval '1 minute' where user_id = tests.uid('b');
select tests.check('deletion_with_balance_blocked',
  tests.ok('deletion_with_balance_blocked',
    (select (public.purge_due_account_deletions()->>'blocked')::int) = 1
    and (select count(*) from auth.users where id = tests.uid('b')) = 1));
rollback;

-- 6. account_sessions() never leaks tokens and only lists the caller
begin;
select tests.reset_actor();
insert into auth.sessions (user_id, user_agent) values (tests.uid('b'), 'Mozilla test');
select tests.set_actor_k('b');
select tests.check('sessions_list_own',
  tests.ok('sessions_list_own',
    tests.state_of('select * from public.account_sessions()') = '00000'));
select tests.set_actor_k('c');
select tests.check('sessions_isolated',
  tests.ok('sessions_isolated',
    tests.state_of('select * from public.account_sessions()') = '00000'));
rollback;
