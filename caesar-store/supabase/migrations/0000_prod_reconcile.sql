-- ============================================================================
-- Production reconciliation, part 0 (runs BEFORE 0001_init).
--
-- The live project (virscqjtbesydsyudgrs) was built from an earlier prototype
-- lineage whose migration history — init_schema_rls_storage,
-- ai_models_and_profile_trigger, auth_roles_hardening, products_admin_columns,
-- account_profiles — does not match the numbered files in this repo. This file
-- bridges the differences so the repository migrations apply unchanged on the
-- live project, while staying a no-op on a clean database.
--
-- Every statement is idempotent and guarded; nothing here deletes rows.
-- ============================================================================

do $$
begin
  -- 1. products: the prototype's draft/published workflow (status column plus a
  --    state-sync trigger) is replaced by the ledger model, where is_active is
  --    the single switch set by admins.
  if to_regclass('public.products') is not null then
    drop trigger if exists products_sync_state_trg on public.products;
    drop function if exists public.products_sync_state();

    alter table public.products drop column if exists status;
    alter table public.products drop column if exists deleted_at;
    alter table public.products drop column if exists published_at;
    alter table public.products drop column if exists compare_at_price;
    alter table public.products drop column if exists short_description;
    alter table public.products drop column if exists tags;
    alter table public.products drop column if exists gallery;
    -- updated_at comes from the prototype stack; the repo schema does not use it.
    alter table public.products drop column if exists updated_at;

    -- 2. release_number is a plain integer in the repo schema; the prototype
    --    made it a generated identity column.
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'products'
        and column_name = 'release_number' and is_identity = 'YES'
    ) then
      alter table public.products alter column release_number drop identity;
    end if;
    alter table public.products alter column release_number drop default;

    -- 3. SeCoin pricing arrives with 20261205100000; create it early only so
    --    that a pre-existing row keeps its price (harmless no-op otherwise).
    alter table public.products add column if not exists secoin_price integer
      check (secoin_price is null or secoin_price > 0);
  end if;

  -- 4. admin_activity_log.id was a bigserial in the prototype; the repo schema
  --    uses uuids so audit rows can be generated client-side before the insert.
  if to_regclass('public.admin_activity_log') is not null
     and (select data_type from information_schema.columns
          where table_schema = 'public' and table_name = 'admin_activity_log'
            and column_name = 'id') <> 'uuid' then
    create sequence if not exists public.admin_activity_log_id_seq;
    alter sequence public.admin_activity_log_id_seq owned by public.admin_activity_log.id;
    alter table public.admin_activity_log alter column id drop default;
    alter table public.admin_activity_log alter column id type uuid using gen_random_uuid();
    alter table public.admin_activity_log alter column id set default gen_random_uuid();
  end if;
end $$;
