-- SeCoin is a ledger, never a client-editable balance. Apply only after review.
alter table public.products add column if not exists secoin_price integer check (secoin_price is null or secoin_price > 0);
create table if not exists public.secoin_wallet_locks (user_id uuid primary key references auth.users(id) on delete cascade);
create table if not exists public.secoin_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  type text not null check (type in ('top_up','purchase','refund','adjustment')),
  amount bigint not null check (amount <> 0),
  status text not null check (status in ('pending','completed','failed')),
  reference text not null unique,
  reason text,
  created_at timestamptz not null default now(),
  check ((type = 'purchase' and amount < 0 and status = 'completed') or (type in ('top_up','refund') and amount > 0) or (type = 'adjustment' and status = 'completed'))
);
create index if not exists secoin_transactions_user_created on public.secoin_transactions(user_id, created_at desc);
create table if not exists public.secoin_purchases (
  user_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  transaction_id uuid not null unique references public.secoin_transactions(id) on delete restrict,
  primary key (user_id, product_id)
);
create table if not exists public.secoin_rate_limits (user_id uuid not null references auth.users(id) on delete cascade, action text not null, created_at timestamptz not null default now());
create index if not exists secoin_rate_window on public.secoin_rate_limits(user_id, action, created_at);
alter table public.secoin_wallet_locks enable row level security;
alter table public.secoin_transactions enable row level security;
alter table public.secoin_purchases enable row level security;
alter table public.secoin_rate_limits enable row level security;
revoke all on public.secoin_wallet_locks, public.secoin_transactions, public.secoin_purchases, public.secoin_rate_limits from public, anon, authenticated;
grant select on public.secoin_transactions, public.secoin_purchases to authenticated;
drop policy if exists secoin_read_own on public.secoin_transactions;
drop policy if exists secoin_read_own on public.secoin_transactions;
create policy secoin_read_own on public.secoin_transactions for select to authenticated using (user_id = auth.uid());
drop policy if exists secoin_purchases_read_own on public.secoin_purchases;
drop policy if exists secoin_purchases_read_own on public.secoin_purchases;
create policy secoin_purchases_read_own on public.secoin_purchases for select to authenticated using (user_id = auth.uid());

-- Always serialize every balance mutation for the same user on this row.
create or replace function public.secoin_lock_wallet(p_user uuid) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.secoin_wallet_locks(user_id) values (p_user) on conflict do nothing;
  perform 1 from public.secoin_wallet_locks where user_id=p_user for update;
end $$;
revoke all on function public.secoin_lock_wallet(uuid) from public, anon, authenticated;
create or replace function public.secoin_balance() returns bigint language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(sum(amount),0)::bigint from public.secoin_transactions where user_id=auth.uid() and status='completed'
$$;
revoke all on function public.secoin_balance() from public, anon;
grant execute on function public.secoin_balance() to authenticated;

create or replace function public.secoin_request_topup(p_amount integer, p_request uuid) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare uid uuid := auth.uid(); existing uuid; result uuid;
begin
  if uid is null then raise exception 'authentication required'; end if;
  if p_amount is null or p_amount < 10 or p_amount > 100000 or p_request is null then raise exception 'invalid amount'; end if;
  perform public.secoin_lock_wallet(uid);
  select id into existing from public.secoin_transactions where reference='topup:' || p_request::text and user_id=uid and amount=p_amount and type='top_up';
  if existing is not null then return existing; end if;
  if (select count(*) from public.secoin_rate_limits where user_id=uid and action='topup' and created_at > now()-interval '1 hour') >= 10 then raise exception 'rate limit exceeded'; end if;
  insert into public.secoin_rate_limits(user_id,action) values(uid,'topup');
  insert into public.secoin_transactions(user_id,type,amount,status,reference) values(uid,'top_up',p_amount,'pending','topup:' || p_request::text) returning id into result;
  return result;
end $$;
revoke all on function public.secoin_request_topup(integer,uuid) from public, anon;
grant execute on function public.secoin_request_topup(integer,uuid) to authenticated;

create or replace function public.secoin_checkout(p_product uuid, p_request uuid) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare uid uuid := auth.uid(); product public.products%rowtype; balance bigint; oid uuid; tx uuid;
begin
  if uid is null or p_request is null then raise exception 'authentication required'; end if;
  perform public.secoin_lock_wallet(uid);
  select order_id into oid from public.secoin_purchases where user_id=uid and product_id=p_product;
  if oid is not null then return oid; end if;
  if (select count(*) from public.secoin_rate_limits where user_id=uid and action='checkout' and created_at > now()-interval '1 minute') >= 10 then raise exception 'rate limit exceeded'; end if;
  insert into public.secoin_rate_limits(user_id,action) values(uid,'checkout');
  select * into product from public.products where id=p_product and is_active for share;
  if not found or product.secoin_price is null then raise exception 'product unavailable'; end if;
  select coalesce(sum(amount),0) into balance from public.secoin_transactions where user_id=uid and status='completed';
  if balance < product.secoin_price then raise exception 'insufficient balance'; end if;
  insert into public.orders(user_id,status,total,paid_at) values(uid,'paid',product.price,now()) returning id into oid;
  insert into public.order_items(order_id,product_id,unit_price,quantity) values(oid,product.id,product.price,1);
  insert into public.download_grants(order_id,product_id,expires_at) values(oid,product.id,now()+interval '7 days');
  insert into public.secoin_transactions(user_id,type,amount,status,reference) values(uid,'purchase',-product.secoin_price,'completed','checkout:' || p_request::text) returning id into tx;
  insert into public.secoin_purchases(user_id,product_id,order_id,transaction_id) values(uid,product.id,oid,tx);
  return oid;
end $$;
revoke all on function public.secoin_checkout(uuid,uuid) from public, anon;
-- Checkout remains disabled until secure fulfillment and integration tests are in place.

-- Manual confirmation is idempotent and requires an auditable reason.
create or replace function public.secoin_admin_confirm(p_transaction uuid, p_reason text) returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare entry public.secoin_transactions%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 or length(p_reason) > 500 then raise exception 'reason required'; end if;
  select * into entry from public.secoin_transactions where id=p_transaction and type='top_up';
  if not found then raise exception 'top up not found'; end if;
  perform public.secoin_lock_wallet(entry.user_id);
  select * into entry from public.secoin_transactions where id=p_transaction for update;
  if entry.status='completed' then return; end if;
  if entry.status <> 'pending' then raise exception 'invalid status'; end if;
  update public.secoin_transactions set status='completed', reason=trim(p_reason) where id=entry.id;
  insert into public.admin_activity_log(actor_id,action,entity,entity_id,detail) values(auth.uid(),'secoin.confirm','secoin_transaction',entry.id::text,jsonb_build_object('reason',trim(p_reason),'user_id',entry.user_id,'amount',entry.amount));
end $$;
revoke all on function public.secoin_admin_confirm(uuid,text) from public, anon;
grant execute on function public.secoin_admin_confirm(uuid,text) to authenticated;

create or replace function public.secoin_admin_adjust(p_user uuid,p_amount integer,p_reason text,p_request uuid) returns uuid language plpgsql security definer set search_path = pg_catalog, public as $$
declare bal bigint; tx uuid;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'forbidden'; end if;
  if p_user is null or p_request is null or p_amount is null or p_amount=0 or abs(p_amount::bigint)>100000 or length(trim(coalesce(p_reason,''))) < 5 or length(p_reason)>500 then raise exception 'invalid adjustment'; end if;
  perform public.secoin_lock_wallet(p_user);
  select id into tx from public.secoin_transactions where reference='adjustment:'||p_request::text and user_id=p_user and amount=p_amount and type='adjustment';
  if tx is not null then return tx; end if;
  select coalesce(sum(amount),0) into bal from public.secoin_transactions where user_id=p_user and status='completed';
  if bal+p_amount<0 then raise exception 'insufficient balance'; end if;
  insert into public.secoin_transactions(user_id,type,amount,status,reference,reason) values(p_user,'adjustment',p_amount,'completed','adjustment:'||p_request::text,trim(p_reason)) returning id into tx;
  insert into public.admin_activity_log(actor_id,action,entity,entity_id,detail) values(auth.uid(),'secoin.adjust','secoin_transaction',tx::text,jsonb_build_object('reason',trim(p_reason),'user_id',p_user,'amount',p_amount));
  return tx;
end $$;
revoke all on function public.secoin_admin_adjust(uuid,integer,text,uuid) from public, anon;
grant execute on function public.secoin_admin_adjust(uuid,integer,text,uuid) to authenticated;
create or replace function public.secoin_admin_transactions() returns setof public.secoin_transactions language sql stable security definer set search_path=pg_catalog,public as $$
  select * from public.secoin_transactions where auth.uid() is not null and public.is_admin() order by created_at desc limit 500
$$;
revoke all on function public.secoin_admin_transactions() from public, anon;
grant execute on function public.secoin_admin_transactions() to authenticated;

-- Price changes and their audit record are committed together.
create or replace function public.secoin_admin_set_price(p_product uuid, p_price integer, p_reason text)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare old_price integer;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'forbidden'; end if;
  if p_product is null or (p_price is not null and (p_price < 1 or p_price > 100000))
     or length(trim(coalesce(p_reason, ''))) < 5 or length(p_reason) > 500 then
    raise exception 'invalid price or reason';
  end if;
  select secoin_price into old_price from public.products where id = p_product for update;
  if not found then raise exception 'product not found'; end if;
  update public.products set secoin_price = p_price where id = p_product;
  insert into public.admin_activity_log(actor_id, action, entity, entity_id, detail)
  values(auth.uid(), 'secoin.price', 'product', p_product::text,
         jsonb_build_object('old_price', old_price, 'new_price', p_price, 'reason', trim(p_reason)));
end $$;
revoke all on function public.secoin_admin_set_price(uuid, integer, text) from public, anon;
grant execute on function public.secoin_admin_set_price(uuid, integer, text) to authenticated;
