-- ============================================================================
-- Caêsâr upgrade: accounts, SeCoin ledger, purchase gate, captcha, audit.
-- Apply after 0001_init.sql, 20261205_auth_roles.sql,
-- 20261205080650_account_profiles.sql and 20261205100000_secoin_ledger.sql.
--
-- Principles enforced here (server-side, not cosmetic):
--   * balance is derived from secoin_transactions only, never edited by clients
--   * every money mutation runs inside one atomic, wallet-locked transaction
--   * purchases require login + confirmed email + a server-verified captcha use
--   * product prompt content is column-privilege protected and served only to buyers
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Helpers
-- ---------------------------------------------------------------------------
-- create extension if not exists pgcrypto; (pgcrypto present on Supabase; omitted only in the bare local PG harness)

-- Admin is resolved from the server-side role table, not from client state.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role = 'admin'
  );
$$;
-- Policies execute as the calling role, so both anon and authenticated need this.
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.assert_confirmed_email()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  uid uuid := auth.uid();
  confirmed timestamptz;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select u.email_confirmed_at into confirmed from auth.users u where u.id = uid;
  if confirmed is null then
    raise exception 'email_not_verified' using errcode = '42501';
  end if;
  return uid;
end;
$$;
revoke all on function public.assert_confirmed_email() from public, anon, authenticated;

-- Server-issued, single-use captcha proof. Only the API (service_role) inserts.
create table if not exists public.captcha_uses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete cascade,
  action     text not null check (char_length(action) between 3 and 40),
  ip_hash    text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  used_at    timestamptz
);
alter table public.captcha_uses enable row level security;
revoke all on public.captcha_uses from public, anon, authenticated;
create index if not exists captcha_uses_user_idx on public.captcha_uses(user_id, action, created_at desc);

create or replace function public.consume_captcha(p_id uuid, p_action text, p_user uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare hit public.captcha_uses%rowtype;
begin
  if p_id is null then
    raise exception 'captcha_required' using errcode = '42501';
  end if;

  select * into hit from public.captcha_uses where id = p_id for update;
  if not found
     or hit.used_at is not null
     or hit.expires_at < now()
     or hit.action <> p_action
     or (hit.user_id is not null and hit.user_id <> p_user)
  then
    raise exception 'captcha_invalid' using errcode = '42501';
  end if;

  update public.captcha_uses set used_at = now() where id = hit.id;
end;
$$;
revoke all on function public.consume_captcha(uuid, text, uuid) from public, anon, authenticated;

-- Generic server-side rate limiting for auth and money actions.
create table if not exists public.action_rate_limits (
  id         bigserial primary key,
  actor      text not null,
  action     text not null,
  created_at timestamptz not null default now()
);
alter table public.action_rate_limits enable row level security;
revoke all on public.action_rate_limits from public, anon, authenticated;
create index if not exists action_rate_limits_lookup on public.action_rate_limits(actor, action, created_at desc);

-- Returns true when the action is allowed (and records the hit).
create or replace function public.rate_limit_hit(
  p_actor text, p_action text, p_limit integer, p_window interval, p_min_gap interval default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare recent integer; last_hit timestamptz;
begin
  if p_actor is null or p_actor = '' or p_limit is null or p_limit < 1 then
    return false;
  end if;

  delete from public.action_rate_limits
  where created_at < now() - interval '2 days';

  select count(*), max(created_at) into recent, last_hit
  from public.action_rate_limits
  where actor = p_actor and action = p_action and created_at > now() - p_window;

  if recent >= p_limit then
    return false;
  end if;
  if p_min_gap is not null and last_hit is not null and last_hit > now() - p_min_gap then
    return false;
  end if;

  insert into public.action_rate_limits(actor, action) values (p_actor, p_action);
  return true;
end;
$$;
revoke all on function public.rate_limit_hit(text, text, integer, interval, interval) from public, anon, authenticated;

-- Security audit trail (append-only for clients; readable by admins only).
create table if not exists public.security_log (
  id         bigserial primary key,
  user_id    uuid references auth.users(id) on delete set null,
  action     text not null check (char_length(action) between 3 and 60),
  ip_hash    text,
  user_agent text,
  detail     jsonb,
  created_at timestamptz not null default now()
);
alter table public.security_log enable row level security;
revoke all on public.security_log from public, anon, authenticated;
drop policy if exists security_log_admin_read on public.security_log;
create policy security_log_admin_read on public.security_log
  for select to authenticated using (public.is_admin());
create index if not exists security_log_user_idx on public.security_log(user_id, created_at desc);

-- Server-side configuration (1 SeCoin value, bonus tiers, QRIS payload...).
create table if not exists public.app_config (
  key        text primary key check (char_length(key) <= 64),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on public.app_config from public, anon, authenticated;
grant select on public.app_config to anon, authenticated;
drop policy if exists app_config_public_read on public.app_config;
create policy app_config_public_read on public.app_config for select to anon, authenticated
  using (key in ('topup_bonus', 'secoin_rupiah', 'qris'));

insert into public.app_config (key, value) values
  ('secoin_rupiah', '{"value": 1000}'::jsonb),
  ('topup_bonus', '[{"min": 50, "bonus": 5}, {"min": 100, "bonus": 15}, {"min": 500, "bonus": 100}]'::jsonb),
  ('qris', '{"payload": "", "merchant": "Caêsâr"}'::jsonb)
on conflict (key) do nothing;

create or replace function public.secoin_rupiah()
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((value->>'value')::integer, 1000) from public.app_config where key = 'secoin_rupiah';
$$;
revoke all on function public.secoin_rupiah() from public, anon;
grant execute on function public.secoin_rupiah() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Catalog: protected prompt content, bundles, column-level grants
-- ---------------------------------------------------------------------------
alter table public.products add column if not exists prompt_content text;
alter table public.products add column if not exists ai_models text[] not null default '{}'::text[];
alter table public.products add column if not exists sales_count integer not null default 0;
alter table public.products add column if not exists sort_order integer not null default 0;
alter table public.products add column if not exists preview_ratio smallint not null default 30
  check (preview_ratio between 10 and 60);

-- secoin_price is added by 20261206095000_secoin_ledger.sql; keep this migration
-- independent of apply order by making sure it exists before granting columns.
alter table public.products add column if not exists secoin_price integer
  check (secoin_price is null or secoin_price > 0);

-- Public catalog exposes metadata only. Prompt content and file paths never leave
-- the server except through purchase_prompt()/signed URLs.
revoke select on public.products from anon, authenticated;
grant select (
  id, slug, name, category, price, secoin_price, description, preview_text,
  rating, image_url, is_bundle, is_active, release_number, created_at,
  sales_count, sort_order, preview_ratio, ai_models
) on public.products to anon, authenticated;

create table if not exists public.product_bundles (
  bundle_id  uuid not null references public.products(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  primary key (bundle_id, product_id),
  check (bundle_id <> product_id)
);
alter table public.product_bundles enable row level security;
revoke all on public.product_bundles from public, anon, authenticated;
grant select on public.product_bundles to anon, authenticated;
drop policy if exists product_bundles_public_read on public.product_bundles;
create policy product_bundles_public_read on public.product_bundles for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 2. Ledger integrity: balance can never go negative
-- ---------------------------------------------------------------------------
create or replace function public.secoin_guard_balance()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare bal bigint;
begin
  if new.status = 'completed' and new.amount < 0 then
    select coalesce(sum(amount), 0) into bal
    from public.secoin_transactions
    where user_id = new.user_id and status = 'completed';
    if bal + new.amount < 0 then
      raise exception 'insufficient balance' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.secoin_guard_balance() from public, anon, authenticated;

drop trigger if exists secoin_transactions_guard on public.secoin_transactions;
create trigger secoin_transactions_guard
  before insert on public.secoin_transactions
  for each row execute function public.secoin_guard_balance();

-- Ledger rows are immutable once written.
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
    raise exception 'ledger is append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.secoin_block_mutation() from public, anon;

drop trigger if exists secoin_transactions_immutable on public.secoin_transactions;
create trigger secoin_transactions_immutable
  before update or delete on public.secoin_transactions
  for each row execute function public.secoin_block_mutation();

-- ---------------------------------------------------------------------------
-- 3. Payments (top-ups)
-- ---------------------------------------------------------------------------
create table if not exists public.payment_orders (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  reference      text not null unique check (reference ~ '^[A-Z0-9-]{8,40}$'),
  secoin_amount  integer not null check (secoin_amount between 10 and 100000),
  bonus_secoin   integer not null default 0 check (bonus_secoin >= 0),
  rupiah_amount  integer not null check (rupiah_amount > 0),
  method         text not null check (method in ('qris', 'whatsapp')),
  status         text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'cancelled')),
  provider_ref   text,
  transaction_id uuid unique references public.secoin_transactions(id) on delete restrict,
  created_at     timestamptz not null default now(),
  paid_at        timestamptz,
  expires_at     timestamptz not null default (now() + interval '24 hours')
);
alter table public.payment_orders enable row level security;
revoke all on public.payment_orders from public, anon, authenticated;
grant select on public.payment_orders to authenticated;
drop policy if exists payment_orders_read_own on public.payment_orders;
create policy payment_orders_read_own on public.payment_orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create index if not exists payment_orders_user_idx on public.payment_orders(user_id, created_at desc);

create or replace function public.topup_bonus(p_amount integer)
returns integer
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce((
    select (tier->>'bonus')::integer
    from public.app_config c,
         jsonb_array_elements(c.value) as tier
    where c.key = 'topup_bonus' and (tier->>'min')::integer <= p_amount
    order by (tier->>'min')::integer desc
    limit 1
  ), 0);
$$;
revoke all on function public.topup_bonus(integer) from public, anon;
grant execute on function public.topup_bonus(integer) to authenticated, service_role;

-- Client requests a top-up: creates a pending payment order (no balance change).
create or replace function public.secoin_topup_request(
  p_amount integer, p_method text, p_request uuid, p_captcha uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  uid uuid;
  rate integer;
  rate_ok boolean;
  existing record;
  created public.payment_orders%rowtype;
  bonus integer;
  qr text;
begin
  uid := public.assert_confirmed_email();
  perform public.consume_captcha(p_captcha, 'topup', uid);

  if p_request is null then
    raise exception 'invalid_request';
  end if;
  if p_amount is null or p_amount < 10 or p_amount > 100000 then
    raise exception 'invalid_amount';
  end if;
  if p_method not in ('qris', 'whatsapp') then
    raise exception 'invalid_method';
  end if;

  rate_ok := public.rate_limit_hit(uid::text, 'secoin_topup', 10, interval '1 hour', interval '10 seconds');
  if not rate_ok then
    raise exception 'rate_limited' using errcode = '42900';
  end if;

  select id, reference, status, secoin_amount, bonus_secoin, rupiah_amount, method, expires_at
    into existing
    from public.payment_orders
    where user_id = uid and reference = 'CAE-' || upper(replace(p_request::text, '-', ''))
    limit 1;
  if existing.id is not null then
    return jsonb_build_object(
      'id', existing.id, 'reference', existing.reference, 'status', existing.status,
      'secoin_amount', existing.secoin_amount, 'bonus_secoin', existing.bonus_secoin,
      'rupiah_amount', existing.rupiah_amount, 'method', existing.method,
      'expires_at', existing.expires_at
    );
  end if;

  if (select count(*) from public.payment_orders
      where user_id = uid and status = 'pending' and expires_at > now()) >= 3 then
    raise exception 'too_many_pending' using errcode = '42900';
  end if;

  select public.secoin_rupiah() into rate;
  bonus := public.topup_bonus(p_amount);
  select coalesce(value->>'payload', '') into qr from public.app_config where key = 'qris';

  insert into public.payment_orders (
    user_id, reference, secoin_amount, bonus_secoin, rupiah_amount, method
  ) values (
    uid,
    'CAE-' || upper(replace(p_request::text, '-', '')),
    p_amount,
    bonus,
    p_amount * rate,
    p_method
  ) returning * into created;

  insert into public.security_log (user_id, action, detail)
  values (uid, 'secoin.topup.request', jsonb_build_object(
    'payment_order', created.id, 'secoin', p_amount, 'bonus', bonus, 'method', p_method
  ));

  return jsonb_build_object(
    'id', created.id, 'reference', created.reference, 'status', created.status,
    'secoin_amount', created.secoin_amount, 'bonus_secoin', created.bonus_secoin,
    'rupiah_amount', created.rupiah_amount, 'method', created.method,
    'expires_at', created.expires_at, 'qr_payload', qr
  );
end;
$$;
revoke all on function public.secoin_topup_request(integer, text, uuid, uuid) from public, anon;
grant execute on function public.secoin_topup_request(integer, text, uuid, uuid) to authenticated;

-- Payment gateway callback (service_role only). Idempotent by reference and by ledger reference.
create or replace function public.payment_mark_paid(
  p_reference text, p_rupiah integer, p_provider_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  po public.payment_orders%rowtype;
  credited integer;
  tx uuid;
begin
  if p_reference is null or p_reference = '' then
    raise exception 'unknown_reference' using errcode = 'P0002';
  end if;

  select * into po from public.payment_orders where reference = p_reference for update;
  if not found then
    raise exception 'unknown_reference' using errcode = 'P0002';
  end if;

  -- Duplicate callback: report success without crediting again.
  if po.status = 'paid' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference', po.reference);
  end if;
  if po.status <> 'pending' then
    raise exception 'order_not_payable' using errcode = 'P0001';
  end if;
  if po.expires_at < now() then
    update public.payment_orders set status = 'expired' where id = po.id;
    raise exception 'order_expired' using errcode = 'P0001';
  end if;
  if p_rupiah is null or p_rupiah <> po.rupiah_amount then
    raise exception 'amount_mismatch' using errcode = '22000';
  end if;

  perform public.secoin_lock_wallet(po.user_id);

  insert into public.secoin_transactions (user_id, type, amount, status, reference, reason)
  values (
    po.user_id, 'top_up', po.secoin_amount + po.bonus_secoin, 'completed',
    'topup:' || po.id::text, null
  )
  on conflict (reference) do nothing
  returning id into tx;

  if tx is null then
    select id into tx from public.secoin_transactions where reference = 'topup:' || po.id::text;
    credited := 0;
  else
    credited := po.secoin_amount + po.bonus_secoin;
  end if;

  update public.payment_orders
    set status = 'paid', paid_at = now(), provider_ref = coalesce(p_provider_ref, provider_ref),
        transaction_id = tx
    where id = po.id;

  insert into public.security_log (user_id, action, detail)
  values (po.user_id, 'secoin.topup.paid', jsonb_build_object(
    'payment_order', po.id, 'credited', credited, 'provider_ref', p_provider_ref
  ));

  insert into public.email_events (user_id, kind, payload)
  values (po.user_id, 'topup_paid', jsonb_build_object(
    'reference', po.reference, 'secoin', po.secoin_amount, 'bonus', po.bonus_secoin,
    'rupiah', po.rupiah_amount
  ));

  return jsonb_build_object(
    'ok', true, 'duplicate', false, 'reference', po.reference,
    'credited', credited, 'user_id', po.user_id
  );
end;
$$;
revoke all on function public.payment_mark_paid(text, integer, text) from public, anon, authenticated;
grant execute on function public.payment_mark_paid(text, integer, text) to service_role;

-- Admin confirms a pending top-up manually (WhatsApp flow). Idempotent.
create or replace function public.secoin_admin_confirm_topup(p_reference text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare po public.payment_orders%rowtype; tx uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 or length(p_reason) > 500 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select * into po from public.payment_orders where reference = p_reference for update;
  if not found then
    raise exception 'unknown_reference' using errcode = 'P0002';
  end if;
  if po.status = 'paid' then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference', po.reference);
  end if;
  if po.status <> 'pending' then
    raise exception 'order_not_payable' using errcode = 'P0001';
  end if;

  perform public.secoin_lock_wallet(po.user_id);

  insert into public.secoin_transactions (user_id, type, amount, status, reference, reason)
  values (po.user_id, 'top_up', po.secoin_amount + po.bonus_secoin, 'completed',
          'topup:' || po.id::text, trim(p_reason))
  on conflict (reference) do nothing
  returning id into tx;

  if tx is null then
    select id into tx from public.secoin_transactions where reference = 'topup:' || po.id::text;
  end if;

  update public.payment_orders
    set status = 'paid', paid_at = now(), transaction_id = tx
    where id = po.id;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'secoin.topup.confirm', 'payment_order', po.id::text,
          jsonb_build_object('reason', trim(p_reason), 'reference', po.reference, 'user_id', po.user_id));

  insert into public.email_events (user_id, kind, payload)
  values (po.user_id, 'topup_paid', jsonb_build_object(
    'reference', po.reference, 'secoin', po.secoin_amount, 'bonus', po.bonus_secoin,
    'rupiah', po.rupiah_amount
  ));

  return jsonb_build_object('ok', true, 'duplicate', false, 'reference', po.reference, 'user_id', po.user_id);
end;
$$;
revoke all on function public.secoin_admin_confirm_topup(text, text) from public, anon;
grant execute on function public.secoin_admin_confirm_topup(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Vouchers
-- ---------------------------------------------------------------------------
create table if not exists public.vouchers (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code = upper(code) and code ~ '^[A-Z0-9-]{3,32}$'),
  kind         text not null check (kind in ('percent', 'amount')),
  value        integer not null check (value > 0),
  max_uses     integer not null default 0 check (max_uses >= 0),
  used_count   integer not null default 0 check (used_count >= 0),
  max_per_user integer not null default 1 check (max_per_user between 1 and 10),
  min_spend    integer not null default 0 check (min_spend >= 0),
  starts_at    timestamptz not null default now(),
  expires_at   timestamptz,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);
alter table public.vouchers enable row level security;
revoke all on public.vouchers from public, anon, authenticated;

create table if not exists public.voucher_redemptions (
  id         uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.vouchers(id) on delete restrict,
  user_id    uuid not null references auth.users(id) on delete cascade,
  order_id   uuid references public.orders(id) on delete set null,
  discount   integer not null check (discount >= 0),
  created_at timestamptz not null default now(),
  unique (voucher_id, order_id)
);
alter table public.voucher_redemptions enable row level security;
revoke all on public.voucher_redemptions from public, anon, authenticated;
grant select on public.voucher_redemptions to authenticated;
drop policy if exists voucher_redemptions_read_own on public.voucher_redemptions;
create policy voucher_redemptions_read_own on public.voucher_redemptions
  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 5. Checkout with purchase gate
-- ---------------------------------------------------------------------------
drop function if exists public.secoin_checkout(uuid, uuid);
drop function if exists public.secoin_checkout(uuid, uuid, uuid);

create or replace function public.secoin_checkout(
  p_product uuid, p_request uuid, p_captcha uuid, p_voucher text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  uid uuid;
  product public.products%rowtype;
  balance bigint;
  price integer;
  discount integer := 0;
  voucher public.vouchers%rowtype;
  order_id uuid;
  tx uuid;
  reference text;
begin
  uid := public.assert_confirmed_email();
  perform public.consume_captcha(p_captcha, 'checkout', uid);

  if p_request is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  reference := 'checkout:' || p_request::text;

  perform public.secoin_lock_wallet(uid);

  -- Idempotent retries return the existing order.
  select sp.order_id into order_id from public.secoin_purchases sp
    where sp.user_id = uid and sp.product_id = p_product;
  if order_id is not null then
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', order_id);
  end if;

  if not public.rate_limit_hit(uid::text, 'secoin_checkout', 10, interval '1 minute', interval '2 seconds') then
    raise exception 'rate_limited' using errcode = '42900';
  end if;

  select * into product from public.products where id = p_product and is_active;
  if not found or product.secoin_price is null then
    raise exception 'product_unavailable' using errcode = 'P0002';
  end if;

  price := product.secoin_price;

  if p_voucher is not null and trim(p_voucher) <> '' then
    select * into voucher from public.vouchers
      where code = upper(trim(p_voucher)) and is_active
      for update;
    if not found
       or voucher.starts_at > now()
       or (voucher.expires_at is not null and voucher.expires_at < now())
       or (voucher.max_uses > 0 and voucher.used_count >= voucher.max_uses)
       or price < voucher.min_spend
       or (select count(*) from public.voucher_redemptions
           where voucher_id = voucher.id and user_id = uid) >= voucher.max_per_user
    then
      raise exception 'voucher_invalid' using errcode = '22023';
    end if;

    discount := case when voucher.kind = 'percent'
      then (price * voucher.value) / 100
      else voucher.value end;
    discount := least(discount, price - 1);
  end if;

  select coalesce(sum(amount), 0) into balance
    from public.secoin_transactions where user_id = uid and status = 'completed';
  if balance < price - discount then
    raise exception 'insufficient_balance' using errcode = 'P0001';
  end if;

  insert into public.orders (user_id, status, total, payment_ref)
  values (uid, 'paid', product.price, reference)
  returning id into order_id;

  insert into public.order_items (order_id, product_id, unit_price, quantity)
  values (order_id, product.id, product.price, 1);

  insert into public.download_grants (order_id, product_id, expires_at)
  values (order_id, product.id, now() + interval '30 days');

  insert into public.secoin_transactions (user_id, type, amount, status, reference)
  values (uid, 'purchase', -(price - discount), 'completed', reference)
  returning id into tx;

  insert into public.secoin_purchases (user_id, product_id, order_id, transaction_id)
  values (uid, product.id, order_id, tx);

  if discount > 0 then
    update public.vouchers set used_count = used_count + 1 where id = voucher.id;
    insert into public.voucher_redemptions (voucher_id, user_id, order_id, discount)
    values (voucher.id, uid, order_id, discount);
  end if;

  update public.products set sales_count = sales_count + 1 where id = product.id;

  insert into public.security_log (user_id, action, detail)
  values (uid, 'secoin.checkout', jsonb_build_object(
    'product', product.id, 'order', order_id, 'price', price, 'discount', discount, 'tx', tx
  ));

  insert into public.email_events (user_id, kind, payload)
  values (uid, 'purchase', jsonb_build_object(
    'order_id', order_id, 'product', product.name, 'secoin', price - discount
  ));

  return jsonb_build_object('ok', true, 'duplicate', false, 'order_id', order_id, 'charged', price - discount);
end;
$$;
revoke all on function public.secoin_checkout(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.secoin_checkout(uuid, uuid, uuid, text) to authenticated;

-- Prompt delivery: only the buyer (or admin) reads protected content. RLS-guarded,
-- server-side, never present in public bundles.
create or replace function public.purchase_prompt(p_product uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  uid uuid := auth.uid();
  owned boolean;
  item public.products%rowtype;
begin
  if uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select exists (
    select 1 from public.secoin_purchases sp
    where sp.user_id = uid and sp.product_id = p_product
  ) or exists (
    select 1
    from public.orders o
    join public.order_items oi on oi.order_id = o.id
    where o.user_id = uid and o.status = 'paid' and oi.product_id = p_product
  ) into owned;

  if not owned and not public.is_admin() then
    raise exception 'not_purchased' using errcode = '42501';
  end if;

  select * into item from public.products where id = p_product and is_active;
  if not found then
    raise exception 'product_unavailable' using errcode = 'P0002';
  end if;

  if not public.is_admin() then
    insert into public.security_log (user_id, action, detail)
    values (uid, 'prompt.access', jsonb_build_object('product', p_product));
  end if;

  return jsonb_build_object(
    'id', item.id, 'name', item.name, 'content', coalesce(item.prompt_content, '')
  );
end;
$$;
revoke all on function public.purchase_prompt(uuid) from public, anon;
grant execute on function public.purchase_prompt(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Reviews (verified buyers only)
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  rating       smallint not null check (rating between 1 and 5),
  body         text not null check (char_length(body) between 3 and 1000),
  author_label text not null check (char_length(author_label) between 1 and 40),
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (user_id, product_id)
);
alter table public.reviews enable row level security;
revoke all on public.reviews from public, anon, authenticated;
grant select (id, product_id, rating, body, author_label, created_at) on public.reviews to anon, authenticated;
drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews for select to anon, authenticated using (is_published);

create or replace function public.review_submit(
  p_product uuid, p_rating integer, p_body text, p_captcha uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  uid uuid;
  label text;
  rid uuid;
  owned boolean;
begin
  uid := public.assert_confirmed_email();
  perform public.consume_captcha(p_captcha, 'review', uid);

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'invalid_rating' using errcode = '22023';
  end if;
  if p_body is null or char_length(trim(p_body)) < 3 or char_length(p_body) > 1000 then
    raise exception 'invalid_body' using errcode = '22023';
  end if;
  if not public.rate_limit_hit(uid::text, 'review_submit', 5, interval '1 hour', interval '30 seconds') then
    raise exception 'rate_limited' using errcode = '42900';
  end if;

  select exists (
    select 1 from public.secoin_purchases where user_id = uid and product_id = p_product
  ) or exists (
    select 1 from public.orders o join public.order_items oi on oi.order_id = o.id
    where o.user_id = uid and o.status = 'paid' and oi.product_id = p_product
  ) into owned;
  if not owned then
    raise exception 'not_purchased' using errcode = '42501';
  end if;

  select left(coalesce(nullif(p.display_name, ''), p.username, 'Customer'), 40)
    into label from public.profiles p where p.id = uid;

  insert into public.reviews (product_id, user_id, rating, body, author_label)
  values (p_product, uid, p_rating, trim(p_body), coalesce(label, 'Customer'))
  on conflict (user_id, product_id) do update
    set rating = excluded.rating, body = excluded.body, created_at = now()
  returning id into rid;

  return rid;
end;
$$;
revoke all on function public.review_submit(uuid, integer, text, uuid) from public, anon;
grant execute on function public.review_submit(uuid, integer, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Wishlist, sessions, email events
-- ---------------------------------------------------------------------------
create table if not exists public.wishlists (
  user_id    uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.wishlists enable row level security;
revoke all on public.wishlists from public, anon;
grant select, insert, delete on public.wishlists to authenticated;
drop policy if exists wishlists_own_read on public.wishlists;
create policy wishlists_own_read on public.wishlists for select to authenticated using (user_id = auth.uid());
drop policy if exists wishlists_own_insert on public.wishlists;
create policy wishlists_own_insert on public.wishlists for insert to authenticated with check (user_id = auth.uid());
drop policy if exists wishlists_own_delete on public.wishlists;
create policy wishlists_own_delete on public.wishlists for delete to authenticated using (user_id = auth.uid());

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

create table if not exists public.email_events (
  id         bigserial primary key,
  user_id    uuid references auth.users(id) on delete set null,
  kind       text not null check (kind in ('topup_paid', 'purchase', 'password_changed', 'account_deleted')),
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  error      text
);
alter table public.email_events enable row level security;
revoke all on public.email_events from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Account data minimisation + admin dashboard helpers
-- ---------------------------------------------------------------------------
create or replace function public.account_scrub(p_user uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or (auth.uid() <> p_user and not public.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.profiles
    set display_name = 'Deleted user', username = null, whatsapp = null,
        avatar_url = null, marketing_opt_in = false
    where id = p_user;
  update public.user_sessions set revoked_at = now() where user_id = p_user and revoked_at is null;
  insert into public.security_log (user_id, action, detail)
  values (p_user, 'account.delete.request', '{}'::jsonb);
end;
$$;
revoke all on function public.account_scrub(uuid) from public, anon;
grant execute on function public.account_scrub(uuid) to authenticated;

create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  revenue bigint;
  topups_today bigint;
  purchases_today bigint;
  users_total bigint;
  best jsonb;
  series jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(sum(total), 0) into revenue from public.orders where status = 'paid';
  select coalesce(sum(secoin_amount + bonus_secoin), 0) into topups_today
    from public.payment_orders where status = 'paid' and paid_at >= date_trunc('day', now());
  select count(*) into purchases_today
    from public.secoin_transactions
    where type = 'purchase' and status = 'completed' and created_at >= date_trunc('day', now());
  select count(*) into users_total from public.profiles;

  select coalesce(jsonb_agg(row_to_json(b) order by b.sales desc), '[]'::jsonb) into best from (
    select p.name, p.id, count(sp.*) as sales
    from public.products p
    left join public.secoin_purchases sp on sp.product_id = p.id
    group by p.id, p.name
    order by sales desc
    limit 5
  ) b;

  select coalesce(jsonb_agg(row_to_json(d) order by d.day), '[]'::jsonb) into series from (
    select day::date as day,
           coalesce(sum(po.secoin_amount + po.bonus_secoin), 0) as secoin
    from generate_series(date_trunc('day', now()) - interval '6 days', date_trunc('day', now()), interval '1 day') day
    left join public.payment_orders po
      on date_trunc('day', po.paid_at) = day and po.status = 'paid'
    group by day
  ) d;

  return jsonb_build_object(
    'revenue_rupiah', revenue,
    'topups_today_secoin', topups_today,
    'purchases_today', purchases_today,
    'users_total', users_total,
    'best_sellers', best,
    'topups_series', series
  );
end;
$$;
revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;

-- Ledger inspection for the admin panel (all transactions, newest first).
create or replace function public.admin_ledger(p_limit integer default 100)
returns setof public.secoin_transactions
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select t.* from public.secoin_transactions t
    order by t.created_at desc
    limit least(coalesce(p_limit, 100), 500);
end;
$$;
revoke all on function public.admin_ledger(integer) from public, anon;
grant execute on function public.admin_ledger(integer) to authenticated;

-- Keep the old admin transaction listing working with the new signature.
drop function if exists public.secoin_admin_transactions();
create or replace function public.secoin_admin_transactions()
returns setof public.secoin_transactions
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select * from public.admin_ledger(500);
$$;
revoke all on function public.secoin_admin_transactions() from public, anon;
grant execute on function public.secoin_admin_transactions() to authenticated;

-- Manual balance correction with a mandatory, audited reason.
create or replace function public.secoin_admin_adjust(
  p_user uuid, p_amount integer, p_reason text, p_request uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare bal bigint; tx uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user is null or p_request is null or p_amount is null or p_amount = 0
     or abs(p_amount::bigint) > 100000
     or length(trim(coalesce(p_reason, ''))) < 5 or length(p_reason) > 500 then
    raise exception 'invalid_adjustment' using errcode = '22023';
  end if;

  perform public.secoin_lock_wallet(p_user);
  select id into tx from public.secoin_transactions
    where reference = 'adjustment:' || p_request::text and user_id = p_user and amount = p_amount;
  if tx is not null then
    return tx;
  end if;

  select coalesce(sum(amount), 0) into bal
    from public.secoin_transactions where user_id = p_user and status = 'completed';
  if bal + p_amount < 0 then
    raise exception 'insufficient_balance' using errcode = 'P0001';
  end if;

  insert into public.secoin_transactions (user_id, type, amount, status, reference, reason)
  values (p_user, 'adjustment', p_amount, 'completed', 'adjustment:' || p_request::text, trim(p_reason))
  returning id into tx;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'secoin.adjust', 'secoin_transaction', tx::text,
          jsonb_build_object('reason', trim(p_reason), 'user_id', p_user, 'amount', p_amount));

  return tx;
end;
$$;
revoke all on function public.secoin_admin_adjust(uuid, integer, text, uuid) from public, anon;
grant execute on function public.secoin_admin_adjust(uuid, integer, text, uuid) to authenticated;

-- Refunds are admin-only and recorded in the ledger.
create or replace function public.secoin_admin_refund(
  p_reference text, p_reason text, p_request uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  tx public.secoin_transactions%rowtype;
  refund uuid;
  exists_already uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_request is null or length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select * into tx from public.secoin_transactions where reference = p_reference;
  if not found or tx.type <> 'purchase' or tx.status <> 'completed' then
    raise exception 'purchase_not_found' using errcode = 'P0002';
  end if;

  select id into exists_already from public.secoin_transactions
    where reference = 'refund:' || p_request::text;
  if exists_already is not null then
    return exists_already;
  end if;

  perform public.secoin_lock_wallet(tx.user_id);
  insert into public.secoin_transactions (user_id, type, amount, status, reference, reason)
  values (tx.user_id, 'refund', -tx.amount, 'completed', 'refund:' || p_request::text, trim(p_reason))
  returning id into refund;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'secoin.refund', 'secoin_transaction', refund::text,
          jsonb_build_object('reason', trim(p_reason), 'original', tx.id, 'amount', -tx.amount));

  return refund;
end;
$$;
revoke all on function public.secoin_admin_refund(text, text, uuid) from public, anon;
grant execute on function public.secoin_admin_refund(text, text, uuid) to authenticated;

-- Update an existing order status (admin only, audited).
create or replace function public.admin_set_order_status(p_order uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'paid', 'failed') or length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.orders set status = p_status,
    paid_at = case when p_status = 'paid' then coalesce(paid_at, now()) else paid_at end
  where id = p_order;
  if not found then raise exception 'order_not_found' using errcode = 'P0002'; end if;

  insert into public.admin_activity_log (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), 'order.status', 'order', p_order::text,
          jsonb_build_object('status', p_status, 'reason', trim(p_reason)));
end;
$$;
revoke all on function public.admin_set_order_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_order_status(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Tighten policies that existed before
-- ---------------------------------------------------------------------------
-- Reviews only from verified buyers (enforced again in review_submit).
drop policy if exists reviews_public_read on public.reviews;
drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews for select to anon, authenticated using (is_published);

-- Profiles are readable by admins (support) but never writable by clients except
-- the safe columns already granted in the previous migration.
drop policy if exists profiles_admin_read on public.profiles;
drop policy if exists profiles_admin_read on public.profiles;
create policy profiles_admin_read on public.profiles for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 10. Seed a starter voucher + feature flags
-- ---------------------------------------------------------------------------
insert into public.vouchers (code, kind, value, max_uses, max_per_user, min_spend, expires_at)
values ('WELCOME10', 'percent', 10, 500, 1, 20, now() + interval '90 days')
on conflict (code) do nothing;

-- Retire the early prototype flows that trusted client input directly.
drop function if exists public.secoin_request_topup(integer, uuid);
drop function if exists public.secoin_admin_confirm(uuid, text);
