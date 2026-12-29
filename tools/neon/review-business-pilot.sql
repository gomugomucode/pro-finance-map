-- Isolated disposable branch only. A database administrator must explicitly allow a
-- synthetic workspace. No base-table grants; no access to migrated workspaces by default.
create table if not exists ledgerly_migration_private.business_pilot_allowlist (
  business_id uuid primary key references public.businesses(id) on delete cascade
);
revoke all on ledgerly_migration_private.business_pilot_allowlist from public, anonymous, authenticated;
create or replace function public.review_pilot_workspaces()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.review_google_identity_verified() then
    raise exception 'Verified migrated Google identity required' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'currency',s.currency) order by b.id)
    from ledgerly_migration_private.business_pilot_allowlist a
    join public.businesses b on b.id=a.business_id join public.business_settings s on s.business_id=b.id
    where public.is_business_member(b.id) and public.has_business_permission(b.id,'reports:view')), '[]'::jsonb);
end $$;
revoke all on function public.review_pilot_workspaces() from public, anonymous, authenticated;
grant execute on function public.review_pilot_workspaces() to authenticated;

create or replace function public.review_pilot_summary(_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.review_google_identity_verified()
    or not exists(select 1 from ledgerly_migration_private.business_pilot_allowlist a where a.business_id=_business_id)
    or not public.has_business_permission(_business_id,'reports:view') then
    raise exception 'Pilot access denied' using errcode='42501';
  end if;
  -- Only document counts and amounts already visible to the report permission.
  -- Expenses/purchases/profit are intentionally omitted unless independently authorized.
  return jsonb_build_object(
    'sales_count',(select count(*)::text from public.sales where business_id=_business_id and sale_type='invoice' and status in ('paid','partial','unpaid')),
    'sales_minor',(select coalesce(sum(total_minor),0)::text from public.sales where business_id=_business_id and sale_type='invoice' and status in ('paid','partial','unpaid')),
    'sales_tax_minor',(select coalesce(sum(tax_minor),0)::text from public.sales where business_id=_business_id and sale_type='invoice' and status in ('paid','partial','unpaid')));
end $$;
revoke all on function public.review_pilot_summary(uuid) from public, anonymous, authenticated;
grant execute on function public.review_pilot_summary(uuid) to authenticated;

-- Limited native posting transport. The canonical RPCs recheck current permissions,
-- tenant ownership, period locks and request-id uniqueness. Do not grant them directly.
create or replace function public.review_pilot_post(_business_id uuid,_request_id uuid,_kind text,_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.review_google_identity_verified()
    or not exists(select 1 from ledgerly_migration_private.business_pilot_allowlist a where a.business_id=_business_id)
    or not public.is_business_member(_business_id) then
    raise exception 'Pilot access denied' using errcode='42501';
  end if;
  if _kind='pos' then return public.sync_pos_sale(_business_id,_request_id,_payload); end if;
  if _kind in ('purchase','expense','sale','payment','stock','transfer','cash') then return public.sync_business_write(_business_id,_request_id,_kind,_payload); end if;
  raise exception 'Unsupported pilot posting';
end $$;
revoke all on function public.review_pilot_post(uuid,uuid,text,jsonb) from public, anonymous, authenticated;
grant execute on function public.review_pilot_post(uuid,uuid,text,jsonb) to authenticated;
