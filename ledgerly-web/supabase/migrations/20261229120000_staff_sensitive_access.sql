-- Financial data must not be accessible through wildcard/column queries by every authenticated role.
-- All application users share the PostgreSQL authenticated role; business permissions are per user.
revoke select on public.products,public.sales_items,public.stock_movements,public.business_accounts from public, anon, authenticated;
revoke select(purchase_price_minor) on public.products from public, anon, authenticated;
revoke select(cost_price_minor) on public.sales_items from public, anon, authenticated;
revoke select(unit_cost_minor) on public.stock_movements from public, anon, authenticated;
revoke select(bank_name,account_number,opening_balance_minor,current_balance_minor) on public.business_accounts from public, anon, authenticated;
grant select(id,business_id,category_id,name,sku,barcode,unit,selling_price_minor,wholesale_price_minor,mrp_minor,tax_rate_bps,current_stock,min_stock_threshold,track_inventory,is_archived,created_at,updated_at) on public.products to authenticated;
grant select(id,sale_id,product_id,item_name,quantity,unit_price_minor,discount_minor,tax_rate_bps,tax_minor,line_total_minor) on public.sales_items to authenticated;
grant select(id,business_id,product_id,warehouse_id,movement_type,quantity,reference_type,reference_id,note,created_by,created_at) on public.stock_movements to authenticated;
grant select(id,business_id,name,account_type,is_default,is_archived,created_at,updated_at) on public.business_accounts to authenticated;

-- Narrow, read-only RPCs explicitly authorize business and module, then redact sensitive fields.
-- Returning table row types supports server-side filtering, ordering, counts and ranges.
create function public.read_business_products(_business_id uuid)
returns setof public.products language sql stable security definer set search_path='' as $$
 select pg_catalog.jsonb_populate_record(null::public.products,
    pg_catalog.to_jsonb(p)||pg_catalog.jsonb_build_object('purchase_price_minor',
      case when public.has_business_permission(_business_id,'profits:view') then p.purchase_price_minor else null end))
 from public.products p where p.business_id=_business_id and auth.uid() is not null
 and public.has_business_permission(_business_id,'inventory:read');
$$;
create function public.read_business_stock_movements(_business_id uuid)
returns setof public.stock_movements language sql stable security definer set search_path='' as $$
 select pg_catalog.jsonb_populate_record(null::public.stock_movements,
    pg_catalog.to_jsonb(m)||pg_catalog.jsonb_build_object('unit_cost_minor',
      case when public.has_business_permission(_business_id,'profits:view') then m.unit_cost_minor else null end))
 from public.stock_movements m where m.business_id=_business_id and auth.uid() is not null
 and public.has_business_permission(_business_id,'inventory:read');
$$;
create function public.read_business_accounts(_business_id uuid)
returns setof public.business_accounts language sql stable security definer set search_path='' as $$
 select pg_catalog.jsonb_populate_record(null::public.business_accounts,
   pg_catalog.to_jsonb(a)||case when public.has_business_permission(_business_id,'accounts:read')
    then '{}'::jsonb else '{"bank_name":null,"account_number":null,"opening_balance_minor":null,"current_balance_minor":null}'::jsonb end)
 from public.business_accounts a where a.business_id=_business_id and auth.uid() is not null
 and (public.has_business_permission(_business_id,'accounts:read') or public.has_business_permission(_business_id,'sales:write')
 or public.has_business_permission(_business_id,'purchases:write') or public.has_business_permission(_business_id,'parties:write')
 or public.has_business_permission(_business_id,'expenses:write') or public.has_business_permission(_business_id,'accounts:write'));
$$;
create function public.read_business_sale_cogs(_business_id uuid,_sale_ids uuid[])
returns table(sale_id uuid,cogs_minor bigint) language sql stable security definer set search_path='' as $$
 select s.id,coalesce(sum(round(i.quantity*i.cost_price_minor)),0)::bigint
 from public.sales s join public.sales_items i on i.sale_id=s.id
 where s.business_id=_business_id and s.id=any(_sale_ids) and cardinality(_sale_ids)<=500
 and auth.uid() is not null and public.has_business_permission(_business_id,'profits:view')
 and public.has_business_permission(_business_id,'sales:read')
 group by s.id;
$$;
revoke all on function public.read_business_products(uuid),public.read_business_stock_movements(uuid),public.read_business_accounts(uuid),public.read_business_sale_cogs(uuid,uuid[]) from public, anon, authenticated;
grant execute on function public.read_business_products(uuid),public.read_business_stock_movements(uuid),public.read_business_accounts(uuid),public.read_business_sale_cogs(uuid,uuid[]) to authenticated;

-- Membership state can only change through explicitly owner-authorized procedures.
revoke insert,update,delete on public.business_members from public, anon, authenticated;
create function public.manage_business_staff(_business_id uuid,_action text,_member_id uuid default null,_role_id uuid default null,_email text default null,_display_name text default null,_status text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_member public.business_members%rowtype; v_id uuid; v_status text;
begin
 if auth.uid() is null or not public.is_business_owner(_business_id) then raise exception 'Forbidden: only the business owner can manage staff'; end if;
 if _role_id is not null and not exists(select 1 from public.roles r where r.id=_role_id and r.key<>'owner' and (r.business_id=_business_id or (r.business_id is null and r.is_system))) then raise exception 'Invalid staff role'; end if;
 if _action='invite' then
   if _role_id is null or _email is null or length(trim(_email))>254 or position('@' in _email)<2 then raise exception 'Invalid invitation'; end if;
   if exists(select 1 from public.business_members m where m.business_id=_business_id and lower(m.invited_email)=lower(trim(_email))) then raise exception 'Staff email already invited'; end if;
   insert into public.business_members(business_id,invited_email,display_name,role_id,status,invited_by)
    values(_business_id,lower(trim(_email)),left(_display_name,100),_role_id,'invited',auth.uid()) returning id into v_id;
 elsif _action in ('update','remove') then
   select * into v_member from public.business_members where id=_member_id and business_id=_business_id for update;
   if not found or v_member.user_id=auth.uid() or exists(select 1 from public.roles where id=v_member.role_id and key='owner') then raise exception 'Staff member not found or protected'; end if;
   v_id:=v_member.id;
   if _action='remove' then delete from public.business_members where id=v_id;
   else
     if _status is not null and _status not in ('active','disabled','invited') then raise exception 'Invalid staff status'; end if;
     v_status:=coalesce(_status,v_member.status);
     if v_status='active' and v_member.user_id is null then v_status:='invited'; end if;
     if v_status='invited' and v_member.user_id is not null then raise exception 'An accepted membership cannot become an invitation'; end if;
     update public.business_members set role_id=coalesce(_role_id,role_id),status=v_status,updated_at=now() where id=v_id;
   end if;
 else raise exception 'Invalid staff action'; end if;
 insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id)
 values(_business_id,auth.uid(),'staff.'||_action,'business_member',v_id);
 return v_id;
end; $$;
revoke all on function public.manage_business_staff(uuid,text,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.manage_business_staff(uuid,text,uuid,uuid,text,text,text) to authenticated;

-- Verified email is read from the managed auth table, not editable user metadata or caller input.
-- BEGIN SUPABASE VERIFIED INVITE ACCEPTANCE
create function public.accept_business_staff_invitations()
returns integer language plpgsql security definer set search_path='' as $$
declare v_email text; v_count integer;
begin
 if auth.uid() is null then raise exception 'Unauthorized'; end if;
 select lower(trim(u.email)) into v_email from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null;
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
revoke all on function public.accept_business_staff_invitations() from public, anon, authenticated;
grant execute on function public.accept_business_staff_invitations() to authenticated;
-- END SUPABASE VERIFIED INVITE ACCEPTANCE

-- Audit entries are generated by privileged operations, not forgeable client inserts.
revoke insert,update,delete on public.activity_logs from public, anon, authenticated;
create function public.audit_business_settings_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_biz uuid;
begin
 if auth.uid() is not null and new is distinct from old then
   if tg_table_name='businesses' then v_biz:=new.id; else v_biz:=new.business_id; end if;
   insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id)
    values(v_biz,auth.uid(),'settings.updated',tg_table_name,v_biz);
 end if;
 return new;
end; $$;
revoke all on function public.audit_business_settings_update() from public, anon, authenticated;
create trigger business_profile_audit after update on public.businesses for each row execute function public.audit_business_settings_update();
create trigger business_settings_audit after update on public.business_settings for each row execute function public.audit_business_settings_update();

-- A stock-only role may edit nonfinancial fields but cannot overwrite an existing cost.
create function public.require_product_cost_permission() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user='authenticated' and not public.has_business_permission(old.business_id,'profits:view') then
   raise exception 'Forbidden: profits:view required to change existing product cost';
 end if;
 return new;
end; $$;
revoke all on function public.require_product_cost_permission() from public, anon, authenticated;
create trigger product_cost_permission before update of purchase_price_minor on public.products
for each row execute function public.require_product_cost_permission();
