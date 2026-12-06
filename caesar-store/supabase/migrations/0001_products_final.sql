-- ============================================================================
-- Production reconciliation, part 1 (runs AFTER 0001_init).
--
-- Normalises what must survive the prototype-to-repo transition:
--   * release_number was NOT NULL in the prototype, optional in the repo schema
--   * is_active must default to true and never be null
--   * secoin_price without its check constraint would break the
--     20261206150000 guard, so it is dropped only when the constraint is absent
--     (i.e. only on the legacy prototype column, never on the repo column).
-- ============================================================================

do $$
begin
  if to_regclass('public.products') is null then
    return;
  end if;

  -- Only the prototype's plain-integer column can be relaxed; the repo schema's
  -- generated identity column must keep its NOT NULL.
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products'
      and column_name = 'release_number' and is_identity = 'NO'
  ) then
    alter table public.products alter column release_number drop not null;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products'
      and column_name = 'is_active'
  ) then
    update public.products set is_active = true where is_active is null;
    alter table public.products alter column is_active set default true;
    alter table public.products alter column is_active set not null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_secoin_price_check'
  ) then
    alter table public.products drop column if exists secoin_price;
  end if;
end $$;
