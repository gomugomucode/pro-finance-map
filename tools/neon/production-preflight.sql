-- Read-only schema/authorization gate. Run on the intended production branch.
-- Every boolean must be true; this is not a data reconciliation or OAuth test.
with required(name) as (values
  ('businesses'),('business_members'),('business_settings'),('products'),('stock_movements'),
  ('parties'),('sales'),('sales_items'),('purchases'),('purchase_items'),('business_expenses'),
  ('ledger_entries'),('business_accounts'),('account_transactions'),('business_write_requests'),
  ('pos_sync_requests'),('vat_identity_snapshots')
), required_functions(signature) as (values
  ('public.sync_business_write(uuid,uuid,text,jsonb)'),
  ('public.sync_pos_sale(uuid,uuid,jsonb)'),
  ('public.review_google_identity_verified()'),
  ('public.review_business_access()'),
  ('public.review_pilot_post(uuid,uuid,text,jsonb)'),
  ('public.read_vat_rate_review(uuid,timestamptz,timestamptz)')
)
select
  to_regclass('neon_auth."user"') is not null as auth_schema_present,
  not exists(select 1 from required where to_regclass('public.' || name) is null) as required_tables_present,
  not exists(select 1 from required_functions where to_regprocedure(signature) is null) as required_functions_present,
  not exists(select 1 from pg_tables where schemaname='public' and not rowsecurity)
    and exists(select 1 from pg_tables where schemaname='public') as all_public_tables_rls,
  exists(select 1 from pg_roles where rolname='authenticated') and not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    cross join pg_roles r
    where n.nspname='public' and c.relkind in ('r','p','v','m','f')
      and r.rolname in ('authenticated','anonymous')
      and (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
  ) as no_direct_table_grants,
  to_regclass('ledgerly_migration_private.user_mapping') is not null as identity_mapping_present,
  exists (select 1 from pg_constraint where conrelid=to_regclass('public.business_write_requests')
    and contype='c' and pg_get_constraintdef(oid) like '%stock%' and pg_get_constraintdef(oid) like '%transfer%' and pg_get_constraintdef(oid) like '%cash%') as latest_queue_schema_present,
  array(select name from required where to_regclass('public.' || name) is null) as missing_tables,
  array(select signature from required_functions where to_regprocedure(signature) is null) as missing_functions;
