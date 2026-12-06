-- Caêsâr: skema awal
-- create extension if not exists pgcrypto; (pgcrypto present on Supabase; omitted only in the bare local PG harness)

-- Helper: admin dicek dari claim JWT user_role
create or replace function public.is_admin()
returns boolean language sql stable as $$
  select coalesce(auth.jwt() ->> 'user_role', '') = 'admin';
$$;

-- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  theme text check (theme in ('light','dark')),
  created_at timestamptz not null default now()
);

-- products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  name text not null check (char_length(name) between 3 and 120),
  category text not null check (category in ('copywriting','desain','coding','riset','produktivitas')),
  price integer not null check (price >= 0),
  description text check (char_length(description) <= 2000),
  preview_text text check (char_length(preview_text) <= 4000),
  rating numeric(2,1) not null default 0 check (rating >= 0 and rating <= 5),
  image_url text check (image_url is null or image_url like 'https://%'),
  file_path text,
  is_bundle boolean not null default false,
  is_active boolean not null default true,
  release_number integer generated always as identity,
  created_at timestamptz not null default now()
);
create index if not exists products_category_idx on public.products(category) where is_active;

-- discount codes
create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 3 and 32),
  percent_off integer check (percent_off between 1 and 100),
  amount_off integer check (amount_off >= 0),
  max_uses integer not null default 0 check (max_uses >= 0),
  used_count integer not null default 0 check (used_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (percent_off is not null and amount_off is null) or
    (percent_off is null and amount_off is not null)
  )
);

-- orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','paid','failed')),
  total integer not null check (total >= 0),
  discount_code_id uuid references public.discount_codes(id) on delete set null,
  payment_ref text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists orders_user_idx on public.orders(user_id);

-- order items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null default 1 check (quantity between 1 and 10)
);

-- grant unduhan: berlaku 7 hari, maks 5 kali
create table if not exists public.download_grants (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  download_count integer not null default 0 check (download_count between 0 and 5),
  created_at timestamptz not null default now()
);

-- pengaturan situs (konten developer, tautan sosial)
create table if not exists public.site_settings (
  key text primary key check (char_length(key) <= 64),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

-- log aktivitas admin
create table if not exists public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) <= 80),
  entity text not null check (char_length(entity) <= 40),
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

-- ===== RLS =====
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.discount_codes enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.download_grants enable row level security;
alter table public.site_settings enable row level security;
alter table public.admin_activity_log enable row level security;

-- profiles: pemilik saja
drop policy if exists profiles_select_own on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_insert_own on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- products: katalog publik dibaca, tulis hanya admin
drop policy if exists products_public_read on public.products;
create policy "products_public_read" on public.products for select to anon, authenticated using (is_active or public.is_admin());
drop policy if exists products_admin_insert on public.products;
create policy "products_admin_insert" on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists products_admin_update on public.products;
create policy "products_admin_update" on public.products for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists products_admin_delete on public.products;
create policy "products_admin_delete" on public.products for delete to authenticated using (public.is_admin());

-- discount codes: admin saja (validasi dilakukan server)
drop policy if exists discount_admin_all on public.discount_codes;
create policy "discount_admin_all" on public.discount_codes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- orders: hanya pemilik yang bisa membaca; penulisan lewat service role (Edge Function)
drop policy if exists orders_select_own on public.orders;
create policy "orders_select_own" on public.orders for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists order_items_select_own on public.order_items;
create policy "order_items_select_own" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin()))
);

drop policy if exists download_grants_select_own on public.download_grants;
create policy "download_grants_select_own" on public.download_grants for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid())
);

-- site settings: dibaca publik, ditulis admin
drop policy if exists site_settings_public_read on public.site_settings;
create policy "site_settings_public_read" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists site_settings_admin_write on public.site_settings;
create policy "site_settings_admin_write" on public.site_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- log: admin saja
drop policy if exists activity_admin_read on public.admin_activity_log;
create policy "activity_admin_read" on public.admin_activity_log for select to authenticated using (public.is_admin());
drop policy if exists activity_admin_insert on public.admin_activity_log;
create policy "activity_admin_insert" on public.admin_activity_log for insert to authenticated with check (public.is_admin());

-- ===== Storage =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 2097152, array['image/jpeg','image/png','image/webp']),
  ('product-files', 'product-files', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists product_images_public_read on storage.objects;
create policy "product_images_public_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');
drop policy if exists product_images_admin_write on storage.objects;
create policy "product_images_admin_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists product_images_admin_update on storage.objects;
create policy "product_images_admin_update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
drop policy if exists product_images_admin_delete on storage.objects;
create policy "product_images_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_files_admin_all on storage.objects;
create policy "product_files_admin_all" on storage.objects for all to authenticated
  using (bucket_id = 'product-files' and public.is_admin())
  with check (bucket_id = 'product-files' and public.is_admin());

-- ===== Seed: konten developer (placeholder aman, bisa diedit admin) =====
insert into public.site_settings (key, value) values
  ('developer', jsonb_build_object(
    'name', 'Raa',
    'role', 'Developer Utama',
    'bio', 'the strongest never came with a joy',
    'avatar_url', 'https://files.catbox.moe/lq81sg.jpg',
    'banner_url', 'https://files.catbox.moe/nuye8z.jpg',
    'tech_stack', jsonb_build_array('React','Vite','Tailwind CSS','Supabase','Vercel')
  )),
  ('social', jsonb_build_object(
    'whatsapp', '6282230304458',
    'instagram', '',
    'x', '',
    'github', ''
  ))
on conflict (key) do nothing;
