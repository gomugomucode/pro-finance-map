-- An idempotency record is private to the posting transaction; clients cannot read or modify it.
create table public.pos_sync_requests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid not null,
  request_id uuid not null,
  payload_hash text not null,
  sale_id uuid,
  created_at timestamptz not null default now(),
  primary key (business_id,actor_user_id,request_id)
);
alter table public.pos_sync_requests enable row level security;
revoke all on public.pos_sync_requests from public, anon, authenticated;

create function public.sync_pos_sale(_business_id uuid,_request_id uuid,_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_request public.pos_sync_requests%rowtype;
  v_item jsonb;
  v_product public.products%rowtype;
  v_sale uuid;
  v_method text;
  v_paid bigint;
  v_account uuid;
  v_party uuid;
  v_due date;
begin
  if v_uid is null or not public.has_business_permission(_business_id,'sales:write')
    or not public.has_business_permission(_business_id,'sales:read')
    or not public.has_business_permission(_business_id,'inventory:read')
    or not public.has_business_permission(_business_id,'parties:read') then
    raise exception 'Forbidden: POS permission required';
  end if;
  if _request_id is null or _payload is null or jsonb_typeof(_payload)<>'object'
    or octet_length(_payload::text)>180000
    or jsonb_typeof(_payload->'items') is distinct from 'array' then raise exception 'Invalid POS request'; end if;
  if jsonb_array_length(_payload->'items') not between 1 and 250 then raise exception 'Invalid POS cart'; end if;
  v_hash := encode(sha256(convert_to(_payload::text,'UTF8')),'hex');
  insert into public.pos_sync_requests(business_id,actor_user_id,request_id,payload_hash)
    values(_business_id,v_uid,_request_id,v_hash) on conflict do nothing;
  select * into v_request from public.pos_sync_requests
    where business_id=_business_id and actor_user_id=v_uid and request_id=_request_id for update;
  if v_request.payload_hash<>v_hash then raise exception 'POS request payload changed'; end if;
  if v_request.sale_id is not null then return v_request.sale_id; end if;
  v_paid := (_payload->>'paid_minor')::bigint;
  v_method := _payload->>'payment_method';
  v_account := (_payload->>'account_id')::uuid;
  v_party := (_payload->>'party_id')::uuid;
  v_due := (_payload->>'due_date')::date;
  if v_paid is null or v_paid<0 or v_method is null or v_method not in ('credit','cash','bank_transfer','qr_wallet')
    or (v_method='credit' and v_paid<>0) or (v_paid=0 and (v_account is not null or v_method<>'credit'))
    or (v_paid>0 and not exists(select 1 from public.business_accounts a where a.id=v_account and a.business_id=_business_id and not a.is_archived
      and a.account_type=case v_method when 'cash' then 'cash' when 'bank_transfer' then 'bank' when 'qr_wallet' then 'wallet' end))
    then raise exception 'Invalid POS payment'; end if;
  if v_party is not null and not exists(select 1 from public.parties p where p.id=v_party and p.business_id=_business_id and not p.is_archived and p.type in ('customer','both')) then raise exception 'Invalid POS customer'; end if;
  -- Preserve lock order used by the posting RPC and validate current prices under locks.
  perform 1 from public.business_settings where business_id=_business_id for update;
  if not found then raise exception 'Business settings missing'; end if;
  if (select count(distinct (x->>'product_id')) from jsonb_array_elements(_payload->'items') x)<>jsonb_array_length(_payload->'items') then raise exception 'Duplicate or missing product'; end if;
  for v_item in select x from jsonb_array_elements(_payload->'items') x order by x->>'product_id' loop
    select * into v_product from public.products where id=(v_item->>'product_id')::uuid and business_id=_business_id and not is_archived for update;
    if not found then raise exception 'POS product unavailable'; end if;
    if (v_item->>'quantity')::numeric is null or (v_item->>'quantity')::numeric not between 0.001 and 1000000
      or round((v_item->>'quantity')::numeric,3)<>(v_item->>'quantity')::numeric
      or (v_item->>'unit_price_minor')::bigint is null
      or ((v_item->>'unit_price_minor')::bigint is distinct from v_product.selling_price_minor and
          (v_item->>'unit_price_minor')::bigint is distinct from v_product.wholesale_price_minor)
      or (v_item->>'tax_rate_bps')::integer is distinct from v_product.tax_rate_bps
      or (v_item->>'discount_minor')::bigint is distinct from 0
      or v_item->>'item_name' is distinct from v_product.name then raise exception 'POS catalog changed; review sale before posting'; end if;
  end loop;
  v_sale := public.record_business_sale(_business_id,v_party,_payload->'items',0,v_paid,v_method,v_account,now(),v_due,null,'invoice');
  update public.pos_sync_requests set sale_id=v_sale where business_id=_business_id and actor_user_id=v_uid and request_id=_request_id;
  return v_sale;
end; $$;
revoke all on function public.sync_pos_sale(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.sync_pos_sale(uuid,uuid,jsonb) to authenticated;

-- A user-requested in-app follow-up is private to the authenticated staff member.
-- No external delivery or customer contact is performed by this function.
create table public.party_reminder_requests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  actor_user_id uuid not null,
  reminder_day date not null,
  notification_id uuid,
  primary key(business_id,party_id,actor_user_id,reminder_day)
);
alter table public.party_reminder_requests enable row level security;
revoke all on public.party_reminder_requests from public, anon, authenticated;
create function public.create_party_followup(_business_id uuid,_party_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_party public.parties%rowtype; v_id uuid; v_day date:=(now() at time zone 'Asia/Kathmandu')::date;
begin
  if v_uid is null or not public.has_business_permission(_business_id,'parties:read') or not public.has_business_permission(_business_id,'parties:write') then raise exception 'Forbidden: party permission required'; end if;
  select * into v_party from public.parties where id=_party_id and business_id=_business_id and not is_archived and type in ('customer','both') and current_balance_minor>0;
  if not found then raise exception 'No outstanding customer balance'; end if;
  insert into public.party_reminder_requests(business_id,party_id,actor_user_id,reminder_day) values(_business_id,_party_id,v_uid,v_day) on conflict do nothing;
  select notification_id into v_id from public.party_reminder_requests where business_id=_business_id and party_id=_party_id and actor_user_id=v_uid and reminder_day=v_day for update;
  if v_id is not null then return v_id; end if;
  insert into public.business_notifications(business_id,recipient_user_id,type,channel,delivery_status,title,body,entity_type,entity_id)
    values(_business_id,v_uid,'payment_reminder','in_app','delivered','Customer payment follow-up','Review the outstanding balance before contacting the customer. No message has been sent.','party',_party_id) returning id into v_id;
  update public.party_reminder_requests set notification_id=v_id where business_id=_business_id and party_id=_party_id and actor_user_id=v_uid and reminder_day=v_day;
  return v_id;
end; $$;
revoke all on function public.create_party_followup(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_party_followup(uuid,uuid) to authenticated;

-- Only trusted procedures may author business notifications. UI can mark readable rows as read.
drop policy if exists "notifications read" on public.business_notifications;
drop policy if exists "notifications write" on public.business_notifications;
create policy "notifications scoped read" on public.business_notifications for select
  using (public.is_business_member(business_id) and (type<>'payment_reminder' or recipient_user_id=auth.uid()));
create policy "notifications scoped mark read" on public.business_notifications for update
  using (public.is_business_member(business_id) and (type<>'payment_reminder' or recipient_user_id=auth.uid()))
  with check (public.is_business_member(business_id) and (type<>'payment_reminder' or recipient_user_id=auth.uid()));
revoke insert,update,delete,truncate on public.business_notifications from public, anon, authenticated;
grant update(is_read) on public.business_notifications to authenticated;
