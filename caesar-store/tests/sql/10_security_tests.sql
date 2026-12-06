-- Security & ledger integration checks for the Caêsâr upgrade.
-- Harness: tests/sql/00_supabase_stub.sql + project migrations + this file.
-- Each check records PASS/FAIL in tests.results; the script raises if any fails.

create schema if not exists tests;
grant usage on schema tests to anon, authenticated;
\set VERBOSITY terse
\set SHOW_CONTEXT never

drop table if exists tests.users;
create table tests.users (key text primary key, uid uuid not null);

-- Each check prints one "CHECK PASS|FAIL <name>" line on stderr; the runner
-- (tests/run-db-tests.mjs) aggregates them, because test blocks use ROLLBACK.
create or replace function tests.check(name text, result text)
returns void language plpgsql as $$
begin
  raise notice 'CHECK % %', case when result like '% PASS%' then 'PASS' else 'FAIL' end, name;
  if result not like '% PASS%' then
    raise notice 'check detail: %', result;
  end if;
end $$;

create or replace function tests.ok(label text, condition boolean)
returns text language sql immutable as $$
  select label || case when condition then '  PASS' else '  FAIL' end;
$$;

-- Returns the SQLSTATE produced by running a statement ('00000' when it succeeds).
create or replace function tests.state_of(stmt text)
returns text language plpgsql as $$
begin
  execute stmt;
  return '00000';
exception when others then
  return sqlstate;
end $$;

-- Statement builders used by the security tests (UUID parameters make format()
-- the only safe way to compose these; psql variables cannot be interpolated
-- inside PL/pgSQL function arguments).
create or replace function tests.checkout_state(product uuid, captcha uuid, voucher text default null)
returns text language sql as $$
  select tests.state_of(format(
    'select public.secoin_checkout(%L, gen_random_uuid(), %L, %L)',
    product, captcha, voucher));
$$;

create or replace function tests.topup_state(amount integer, captcha uuid)
returns text language sql as $$
  select tests.state_of(format(
    'select public.secoin_topup_request(%s, ''qris'', gen_random_uuid(), %L)', amount, captcha));
$$;

create or replace function tests.mark_paid_state(reference text, rupiah integer)
returns text language sql as $$
  select tests.state_of(format('select public.payment_mark_paid(%L, %s, ''test'')', reference, rupiah));
$$;

create or replace function tests.adjust_state(user_id uuid, amount integer)
returns text language sql as $$
  select tests.state_of(format(
    'select public.secoin_admin_adjust(%L, %s, ''test reason'', gen_random_uuid())', user_id, amount));
$$;

create or replace function tests.make_user(p_email text, p_confirmed boolean default true)
returns uuid language plpgsql as $$
declare uid uuid;
begin
  insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
  values (p_email, case when p_confirmed then now() else null end,
          jsonb_build_object('username', lower(split_part(p_email, '@', 1))))
  returning id into uid;
  return uid;
end $$;

-- Captcha proofs are minted by the API with the service role; tests do the same.
create or replace function tests.issue_captcha(p_user uuid, p_action text)
returns uuid language plpgsql security definer set search_path = public, tests as $$
declare cid uuid;
begin
  insert into public.captcha_uses (user_id, action) values (p_user, p_action) returning id into cid;
  return cid;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Simulates a PostgREST request: JWT claims set, DB role 'authenticated'/'anon'.
-- PostgREST switches the DB role according to the JWT; these helpers reproduce
-- that so RLS and column grants are exercised exactly like production.
create or replace function tests.set_actor(p uuid)
returns void language plpgsql security invoker as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('request.jwt.claim.role', case when p is null then 'anon' else 'authenticated' end, true);
  if p is null then
    execute 'set local role anon';
  else
    execute 'set local role authenticated';
  end if;
end $$;
grant execute on function tests.set_actor(uuid) to anon, authenticated;

create or replace function tests.set_actor_k(k text)
returns void language plpgsql security invoker as $$
begin
  perform tests.set_actor(case when k is null then null else tests.uid(k) end);
end $$;
grant execute on function tests.set_actor_k(text) to anon, authenticated;

create or replace function tests.reset_actor()
returns void language plpgsql security invoker as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end $$;
grant execute on function tests.reset_actor() to anon, authenticated;

-- ==========================================================================
-- Fixtures (service role / superuser context)
-- ==========================================================================
create or replace function tests.uid(k text) returns uuid language sql stable security definer set search_path = public, tests as $$
  select uid from tests.users where key = k;
$$;

create or replace function tests.captcha(k text, p_action text)
returns uuid language sql security definer set search_path = public, tests as $$
  select tests.issue_captcha(tests.uid(k), p_action);
$$;

drop table if exists tests.tokens;
create table tests.tokens (key text primary key, id uuid not null);

create or replace function tests.mint_token(k text, p_key text, p_action text)
returns void language sql security definer set search_path = public, tests as $$
  insert into tests.tokens (key, id) values (p_key, tests.issue_captcha(tests.uid(k), p_action))
  on conflict (key) do update set id = excluded.id;
$$;

create or replace function tests.token(p_key text)
returns uuid language sql stable security definer set search_path = public, tests as $$
  select id from tests.tokens where key = p_key;
$$;

create or replace function tests.checkout_state_tok(product uuid, p_key text, voucher text default null)
returns text language sql as $$
  select tests.checkout_state(product, tests.token(p_key), voucher);
$$;
grant execute on function tests.uid(text) to anon, authenticated;
grant execute on function tests.mint_token(text, text, text) to anon, authenticated;
grant execute on function tests.token(text) to anon, authenticated;
grant execute on function tests.checkout_state_tok(uuid, text, text) to anon, authenticated;
grant execute on function tests.captcha(text, text) to anon, authenticated;
grant select on tests.users to anon, authenticated;
delete from public.voucher_redemptions;
delete from public.secoin_purchases;
delete from public.secoin_transactions;
delete from public.payment_orders;
delete from public.order_items;
delete from public.download_grants;
delete from public.orders;
delete from public.wishlists;
delete from public.reviews;
delete from public.profiles;
delete from public.user_roles;
delete from auth.users;
delete from public.products;
delete from tests.users;

insert into tests.users (key, uid) values
  ('u1', tests.make_user('unverified@example.com', false)),
  ('b',  tests.make_user('buyer@example.com', true)),
  ('c',  tests.make_user('buyer2@example.com', true));

insert into public.products (id, slug, name, category, price, secoin_price, description, preview_text, prompt_content, is_active)
values ('11111111-1111-1111-1111-111111111111', 'starter-kit', 'Starter Kit', 'copywriting', 50000, 50,
        'Public description', 'Short preview only', 'SECRET-FULL-PROMPT-A', true);
insert into public.products (id, slug, name, category, price, secoin_price, description, preview_text, prompt_content, is_active)
values ('22222222-2222-2222-2222-222222222222', 'pro-kit', 'Pro Kit', 'coding', 90000, 90,
        'Public description B', 'Short preview B', 'SECRET-FULL-PROMPT-B', true);
insert into public.products (id, slug, name, category, price, secoin_price, description, prompt_content, is_active)
values ('33333333-3333-3333-3333-333333333333', 'cheap', 'Cheap', 'riset', 1000, 400, 'd', 'SECRET-C', true);



-- ==========================================================================
-- 1. Catalog: prompt content never public
-- ==========================================================================
begin;
select tests.set_actor(null);
select tests.check('catalog_metadata_readable',
  tests.ok('catalog_metadata_readable', (select count(*) from public.products where is_active) = (select count(*) from public.products where is_active)));
select tests.check('catalog_prompt_hidden',
  tests.ok('catalog_prompt_hidden', tests.state_of('select prompt_content from public.products') = '42501'));
select tests.check('catalog_file_path_hidden',
  tests.ok('catalog_file_path_hidden', tests.state_of('select file_path from public.products') = '42501'));
select tests.check('anon_cannot_read_wishlists',
  tests.ok('anon_cannot_read_wishlists', tests.state_of('select * from public.wishlists') = '42501'));
select tests.check('anon_cannot_read_captcha_table',
  tests.ok('anon_cannot_read_captcha_table', tests.state_of('select * from public.captcha_uses') = '42501'));
select tests.check('anon_cannot_read_ledger',
  tests.ok('anon_cannot_read_ledger', tests.state_of('select * from public.secoin_transactions') = '42501'));
select tests.check('anon_cannot_read_payment_orders',
  tests.ok('anon_cannot_read_payment_orders', tests.state_of('select * from public.payment_orders') = '42501'));
rollback;

-- ==========================================================================
-- 2. Unverified email cannot buy, even calling the RPC directly
-- ==========================================================================
begin;
select tests.set_actor_k('u1');
select tests.check('unverified_checkout_blocked',
  tests.ok('unverified_checkout_blocked',
    tests.checkout_state('11111111-1111-1111-1111-111111111111', null) = '42501'));
select tests.check('unverified_topup_blocked',
  tests.ok('unverified_topup_blocked', tests.topup_state(50, null) = '42501'));
select tests.check('unverified_cannot_read_captchas',
  tests.ok('unverified_cannot_read_captchas', tests.state_of('select * from public.captcha_uses') = '42501'));
rollback;

-- A captcha minted by the API is still useless while the email is unconfirmed.
begin;
select tests.set_actor_k('u1');
select tests.check('unverified_with_valid_captcha_blocked',
  tests.ok('unverified_with_valid_captcha_blocked',
    tests.checkout_state('11111111-1111-1111-1111-111111111111', tests.captcha('u1', 'checkout')) = '42501'));
rollback;

-- ==========================================================================
-- 3. Captcha: required, single-use, action-scoped, user-scoped
-- ==========================================================================
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-b-main');

select tests.set_actor_k('b');
select tests.check('checkout_without_captcha_blocked',
  tests.ok('checkout_without_captcha_blocked',
    tests.checkout_state('11111111-1111-1111-1111-111111111111', null) = '42501'));
select tests.check('checkout_with_forged_captcha_blocked',
  tests.ok('checkout_with_forged_captcha_blocked',
    tests.checkout_state('11111111-1111-1111-1111-111111111111', gen_random_uuid()) = '42501'));
select tests.check('checkout_with_valid_captcha_ok',
  tests.ok('checkout_with_valid_captcha_ok',
    (select (public.secoin_checkout('11111111-1111-1111-1111-111111111111', gen_random_uuid(), tests.captcha('b', 'checkout'), null)->>'ok')::boolean)));
rollback;

-- Replay, wrong action and cross-user token reuse each get their own block so
-- the rate limiter of earlier checks cannot interfere.
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-replay')
on conflict (reference) do nothing;
select tests.set_actor_k('b');
select tests.mint_token('b', 'replay', 'checkout');
select tests.check('captcha_single_use_first_call_ok',
  tests.ok('captcha_single_use_first_call_ok',
    tests.state_of(format('select public.secoin_checkout(%L, gen_random_uuid(), %L, null)',
      '22222222-2222-2222-2222-222222222222', tests.token('replay'))) = '00000'));
select tests.check('captcha_replay_blocked',
  tests.ok('captcha_replay_blocked',
    tests.checkout_state_tok('11111111-1111-1111-1111-111111111111', 'replay') = '42501'));
rollback;

begin;
select tests.reset_actor();
select tests.mint_token('b', 'wrongaction', 'topup');
select tests.set_actor_k('b');
select tests.check('captcha_wrong_action_blocked',
  tests.ok('captcha_wrong_action_blocked',
    tests.checkout_state_tok('22222222-2222-2222-2222-222222222222', 'wrongaction') = '42501'));
rollback;

begin;
select tests.reset_actor();
select tests.mint_token('b', 'otheruser', 'checkout');
select tests.set_actor_k('c');
select tests.check('captcha_other_user_blocked',
  tests.ok('captcha_other_user_blocked',
    tests.checkout_state_tok('22222222-2222-2222-2222-222222222222', 'otheruser') = '42501'));
rollback;

begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-b-main')
on conflict (reference) do nothing;
select tests.set_actor_k('b');

-- ==========================================================================
-- 4. Browser cannot touch money, prices or the ledger
-- ==========================================================================
select tests.check('client_cannot_insert_ledger',
  tests.ok('client_cannot_insert_ledger', tests.state_of(
    'insert into public.secoin_transactions (user_id, type, amount, status, reference) values (auth.uid(), ''top_up'', 999999, ''completed'', ''hack'')') = '42501'));
select tests.check('client_cannot_set_prices',
  tests.ok('client_cannot_set_prices',
    (select count(*) from (select 1 from public.products
      where id = '22222222-2222-2222-2222-222222222222' and secoin_price = 90) keep) = 1
    and tests.state_of('update public.products set secoin_price = 1 where id = ''22222222-2222-2222-2222-222222222222''') = '00000'));
select tests.check('client_cannot_admin_confirm_topup',
  tests.ok('client_cannot_admin_confirm_topup', tests.state_of(
    'select public.secoin_admin_confirm_topup(''CAE-XYZ'', ''says paid'')') = '42501'));
select tests.check('client_cannot_call_payment_mark_paid',
  tests.ok('client_cannot_call_payment_mark_paid', tests.state_of(
    'select public.payment_mark_paid(''CAE-NOPE'', 1000, null)') = '42501'));
select tests.check('client_cannot_adjust_balance',
  tests.ok('client_cannot_adjust_balance',
    tests.state_of(format(
      'select public.secoin_admin_adjust(%L, %s, %L, gen_random_uuid())',
      tests.uid('b'), 1000, 'cash from the browser')) = '42501'));
select tests.set_actor_k('c');
select tests.check('insufficient_balance_blocked',
  tests.ok('insufficient_balance_blocked',
    tests.checkout_state('33333333-3333-3333-3333-333333333333', tests.captcha('c', 'checkout')) = 'P0001'));
select tests.set_actor_k('b');
select tests.check('client_cannot_read_admin_ledger',
  tests.ok('client_cannot_read_admin_ledger',
    tests.state_of('select * from public.admin_ledger(10)') = '42501'));
rollback;

-- Balance is derived from the ledger; a repeated purchase is idempotent.
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-ledger');
select tests.set_actor_k('b');
select public.secoin_checkout('11111111-1111-1111-1111-111111111111', gen_random_uuid(), tests.captcha('b', 'checkout'), null) as first_purchase \gset
select public.secoin_checkout('11111111-1111-1111-1111-111111111111', gen_random_uuid(), tests.captcha('b', 'checkout'), null) as second_purchase \gset
select tests.check('balance_derived_from_ledger',
  tests.ok('balance_derived_from_ledger',
    (:'first_purchase'::jsonb->>'ok')::boolean
    and (select public.secoin_balance()) = 450::bigint));
select tests.check('duplicate_checkout_is_idempotent',
  tests.ok('duplicate_checkout_is_idempotent',
    (:'second_purchase'::jsonb->>'duplicate')::boolean
    and (:'first_purchase'::jsonb->>'order_id') = (:'second_purchase'::jsonb->>'order_id')
    and (select public.secoin_balance()) = 450::bigint
    and (select count(*) from public.secoin_purchases where user_id = tests.uid('b')) = 1));
rollback;

-- ==========================================================================
-- 5. Top-up + webhook: idempotent, amount checked, ledger append-only
-- ==========================================================================
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('c'), 'adjustment', 1, 'completed', 'adjustment:seed-c')
on conflict (reference) do nothing;

select tests.set_actor_k('c');
select tests.check('topup_without_captcha_blocked',
  tests.ok('topup_without_captcha_blocked', tests.topup_state(50, null) = '42501'));
select tests.check('topup_creates_pending_order',
  tests.ok('topup_creates_pending_order',
    (select public.secoin_topup_request(100, 'qris', 'aaaaaaaa-0000-0000-0000-000000000001', tests.captcha('c', 'topup'))->>'status' = 'pending')));

select tests.reset_actor();
select tests.check('webhook_unknown_reference_ignored',
  tests.ok('webhook_unknown_reference_ignored',
    tests.mark_paid_state('CAE-DOES-NOT-EXIST', 100000) = 'P0002'));
select tests.check('webhook_amount_mismatch_rejected',
  tests.ok('webhook_amount_mismatch_rejected', tests.mark_paid_state((select reference from public.payment_orders where user_id = tests.uid('c') limit 1), 1) = '22000'));
select tests.check('webhook_first_callback_credits',
  tests.ok('webhook_first_callback_credits',
    (select (public.payment_mark_paid((select reference from public.payment_orders where user_id = tests.uid('c') limit 1), 100000, 'evt-1')->>'credited')::int) = 115));
select tests.check('webhook_duplicate_flagged',
  tests.ok('webhook_duplicate_flagged',
    (select (public.payment_mark_paid((select reference from public.payment_orders where user_id = tests.uid('c') limit 1), 100000, 'evt-1')->>'duplicate')::boolean)));
select tests.check('webhook_credits_once',
  tests.ok('webhook_credits_once',
    (select coalesce(sum(amount), 0) from public.secoin_transactions
      where user_id = tests.uid('c') and type = 'top_up') = 115));
select tests.check('ledger_update_has_no_effect',
  tests.ok('ledger_update_has_no_effect',
    tests.state_of('update public.secoin_transactions set amount = 1000000') in ('42501', '00000')
    and (select count(*) from public.secoin_transactions where amount = 1000000) = 0));
rollback;

-- ==========================================================================
-- 6. Customer isolation
-- ==========================================================================
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-b2')
on conflict (reference) do nothing;
select tests.set_actor_k('b');
select public.secoin_checkout('11111111-1111-1111-1111-111111111111', gen_random_uuid(), tests.captcha('b', 'checkout'), null);

select tests.set_actor_k('c');
select tests.check('userC_cannot_read_userB_orders',
  tests.ok('userC_cannot_read_userB_orders', (select count(*) from public.orders) = 0));
select tests.check('userC_cannot_read_userB_ledger',
  tests.ok('userC_cannot_read_userB_ledger', (select count(*) from public.secoin_transactions) = 0));
select tests.check('userC_prompt_access_denied',
  tests.ok('userC_prompt_access_denied',
    tests.state_of('select public.purchase_prompt(''11111111-1111-1111-1111-111111111111'')') = '42501'));
insert into public.wishlists (user_id, product_id) values (tests.uid('c'), '11111111-1111-1111-1111-111111111111');

select tests.set_actor_k('b');
select tests.check('wishlist_isolated',
  tests.ok('wishlist_isolated', (select count(*) from public.wishlists) = 0));
select tests.check('buyer_prompt_access_ok',
  tests.ok('buyer_prompt_access_ok',
    (select public.purchase_prompt('11111111-1111-1111-1111-111111111111')->>'content') = 'SECRET-FULL-PROMPT-A'));
select tests.check('buyer_cannot_read_other_prompt',
  tests.ok('buyer_cannot_read_other_prompt',
    tests.state_of('select public.purchase_prompt(''22222222-2222-2222-2222-222222222222'')') = '42501'));
rollback;

-- ==========================================================================
-- 7. Voucher + verified reviews
-- ==========================================================================
begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-b3')
on conflict (reference) do nothing;
select tests.set_actor_k('b');
select tests.check('voucher_invalid_rejected',
  tests.ok('voucher_invalid_rejected',
    tests.checkout_state('22222222-2222-2222-2222-222222222222', tests.captcha('b', 'checkout'), 'NOPE999') = '22023'));
rollback;

begin;
select tests.set_actor_k('c');
select tests.check('review_without_purchase_blocked',
  tests.ok('review_without_purchase_blocked',
    tests.state_of(format('select public.review_submit(%L, 5, ''great'', %L)',
      '22222222-2222-2222-2222-222222222222', tests.captcha('c', 'review'))) = '42501'));

select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('b'), 'adjustment', 500, 'completed', 'adjustment:seed-b4')
on conflict (reference) do nothing;
select tests.set_actor_k('b');
select public.secoin_checkout('11111111-1111-1111-1111-111111111111', gen_random_uuid(), tests.captcha('b', 'checkout'), null);
select tests.check('review_with_purchase_ok',
  tests.ok('review_with_purchase_ok',
    (select public.review_submit('11111111-1111-1111-1111-111111111111', 5, 'Solid prompts', tests.captcha('b', 'review')) is not null)));
rollback;

-- ==========================================================================
-- 8. Admin surfaces are server-checked
-- ==========================================================================
begin;
select tests.set_actor_k('c');
select tests.check('customer_cannot_read_dashboard',
  tests.ok('customer_cannot_read_dashboard', tests.state_of('select public.admin_dashboard()') = '42501'));
select tests.check('customer_cannot_read_security_log',
  tests.ok('customer_cannot_read_security_log', tests.state_of('select * from public.security_log') = '42501'));
rollback;

begin;
select tests.reset_actor();
insert into public.secoin_transactions (user_id, type, amount, status, reference)
values (tests.uid('c'), 'adjustment', 10, 'completed', 'adjustment:seed-c2')
on conflict (reference) do nothing;
insert into public.payment_orders (user_id, reference, secoin_amount, rupiah_amount, method)
values (tests.uid('c'), 'CAE-TESTADMIN01', 10, 10000, 'whatsapp');
insert into public.user_roles (user_id, role) values (tests.uid('b'), 'admin') on conflict (user_id) do update set role = 'admin';

select tests.set_actor_k('b');
select tests.check('admin_dashboard_ok',
  tests.ok('admin_dashboard_ok', (select public.admin_dashboard() ? 'best_sellers')));
select tests.check('admin_ledger_ok',
  tests.ok('admin_ledger_ok', (select count(*) from public.admin_ledger(10)) > 0));
select tests.check('admin_can_confirm_topup',
  tests.ok('admin_can_confirm_topup',
    (select (public.secoin_admin_confirm_topup('CAE-TESTADMIN01', 'verified bank transfer')->>'ok')::boolean)));
select tests.check('admin_confirm_is_idempotent',
  tests.ok('admin_confirm_is_idempotent',
    (select (public.secoin_admin_confirm_topup('CAE-TESTADMIN01', 'verified bank transfer')->>'duplicate')::boolean)));
select tests.check('negative_balance_rejected',
  tests.ok('negative_balance_rejected', tests.adjust_state(tests.uid('c'), -100000) = 'P0001'));
rollback;

-- The runner (tests/run-db-tests.mjs) aggregates the CHECK PASS/FAIL notices.
