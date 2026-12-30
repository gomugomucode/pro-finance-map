-- Harden legacy trigger functions without modifying existing financial records.
alter function public.set_merchants_updated_at() set search_path = pg_catalog;
alter function public.set_wealth_updated_at() set search_path = pg_catalog;
-- This trigger is invoked by PostgreSQL, not a public RPC.
revoke execute on function public.tg_update_loan_paid() from public, anon, authenticated;
