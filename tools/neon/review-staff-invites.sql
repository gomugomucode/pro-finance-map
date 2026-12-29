-- Isolated Neon review branch only. Requires review-oauth.sql and canonical Phase 8 schema.
-- Explicit acceptance by a reconciled Google identity; no business data grants.
create or replace function public.review_accept_migrated_staff_invites()
returns integer language plpgsql security definer set search_path='' as $$
declare v_email text; v_count integer;
begin
 if auth.uid() is null or not public.review_google_identity_verified() then
   raise exception 'Verified migrated Google identity required' using errcode='42501';
 end if;
 select lower(trim(u.email)) into v_email from neon_auth."user" u where u.id=auth.uid() and u."emailVerified" is true;
 if v_email is null or v_email='' then return 0; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,0));
 with pending as (
   select distinct on (m.business_id) m.id from public.business_members m join public.roles r on r.id=m.role_id
   where m.user_id is null and m.status='invited' and lower(trim(m.invited_email))=v_email
    and r.key<>'owner' and (r.business_id=m.business_id or (r.business_id is null and r.is_system))
    and not exists(select 1 from public.business_members b where b.business_id=m.business_id and b.user_id=auth.uid())
   order by m.business_id,m.created_at,m.id
 ), accepted as (
   update public.business_members m set user_id=auth.uid(),status='active',updated_at=now()
   from pending p where m.id=p.id and m.user_id is null and m.status='invited'
   returning m.id,m.business_id
 )
 insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id)
 select business_id,auth.uid(),'staff.accepted','business_member',id from accepted;
 get diagnostics v_count=row_count;
 return v_count;
end; $$;
revoke all on function public.review_accept_migrated_staff_invites() from public, anonymous, authenticated;
grant execute on function public.review_accept_migrated_staff_invites() to authenticated;
