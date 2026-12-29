-- Idempotent purchase and expense posting. No client access to request journal.
create table public.business_write_requests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid not null,
  request_id uuid not null,
  kind text not null check (kind in ('purchase','expense')),
  payload_hash text not null,
  document_id uuid,
  primary key (business_id,actor_user_id,request_id)
);
alter table public.business_write_requests enable row level security;
revoke all on public.business_write_requests from public, anon, authenticated;

create function public.sync_business_write(_business_id uuid,_request_id uuid,_kind text,_payload jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_request public.business_write_requests%rowtype;
  v_id uuid;
  v_permission text;
begin
  if _kind='purchase' then v_permission:='purchases';
  elsif _kind='expense' then v_permission:='expenses';
  else raise exception 'Invalid posting kind'; end if;
  if v_uid is null or not public.has_business_permission(_business_id,v_permission||':write')
    or not public.has_business_permission(_business_id,v_permission||':read') then raise exception 'Forbidden: posting permission required'; end if;
  if _request_id is null or _payload is null or jsonb_typeof(_payload)<>'object'
    or octet_length(_payload::text)>180000 or _payload->>'business_id' is distinct from _business_id::text then raise exception 'Invalid posting request'; end if;
  v_hash:=encode(sha256(convert_to(_payload::text,'UTF8')),'hex');
  insert into public.business_write_requests(business_id,actor_user_id,request_id,kind,payload_hash)
    values(_business_id,v_uid,_request_id,_kind,v_hash) on conflict do nothing;
  select * into v_request from public.business_write_requests
    where business_id=_business_id and actor_user_id=v_uid and request_id=_request_id for update;
  if v_request.kind<>_kind or v_request.payload_hash<>v_hash then raise exception 'Posting request payload changed'; end if;
  if v_request.document_id is not null then return v_request.document_id; end if;
  -- Post on the server's current accounting date; canonical RPCs enforce period locks,
  -- tenant ownership, balances and stock. Do not accept a client-supplied posting timestamp.
  if _kind='purchase' then
    if jsonb_typeof(_payload->'items') is distinct from 'array' then raise exception 'Invalid purchase items'; end if;
    if jsonb_array_length(_payload->'items') not between 1 and 250 then raise exception 'Invalid purchase items'; end if;
    v_id:=public.record_business_purchase(_business_id,(_payload->>'party_id')::uuid,_payload->'items',
      (_payload->>'discount_minor')::bigint,(_payload->>'paid_minor')::bigint,_payload->>'payment_method',
      (_payload->>'account_id')::uuid,now(),(_payload->>'due_date')::date,_payload->>'notes');
  else
    v_id:=(public.record_business_expense_atomic(_business_id,_payload->>'title',(_payload->>'amount_minor')::bigint,
      (_payload->>'account_id')::uuid,(_payload->>'category_id')::uuid,_payload->>'payment_method',_payload->>'vendor_name',
      _payload->>'reference_number',now(),_payload->>'notes')).id;
  end if;
  if v_id is null then raise exception 'Posting not confirmed'; end if;
  update public.business_write_requests set document_id=v_id where business_id=_business_id and actor_user_id=v_uid and request_id=_request_id;
  return v_id;
end $$;
revoke all on function public.sync_business_write(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.sync_business_write(uuid,uuid,text,jsonb) to authenticated;

-- External reminders are opt-in per customer, phone and channel. The app cannot claim or send.
create table public.party_reminder_consent (
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  channel text not null check(channel in ('sms','whatsapp')),
  phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
  consented_at timestamptz not null default now(),
  primary key(business_id,party_id,channel)
);
create table public.external_reminder_attempts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  channel text not null check(channel in ('sms','whatsapp')),
  week_start date not null,
  consented_at timestamptz not null,
  status text not null default 'claimed' check(status in ('claimed','accepted','uncertain')),
  provider_id text,
  created_at timestamptz not null default now(),
  unique(business_id,party_id,week_start)
);
alter table public.party_reminder_consent enable row level security;
alter table public.external_reminder_attempts enable row level security;
revoke all on public.party_reminder_consent,public.external_reminder_attempts from public, anon, authenticated;

create function public.set_party_reminder_consent(_business_id uuid,_party_id uuid,_channel text,_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_phone text;
begin
  if auth.uid() is null or not exists(select 1 from public.businesses where id=_business_id and owner_id=auth.uid()) then
    raise exception 'Forbidden: owner required'; end if;
  if _channel not in ('sms','whatsapp') or _enabled is null then raise exception 'Invalid consent'; end if;
  if not _enabled then
    delete from public.party_reminder_consent where business_id=_business_id and party_id=_party_id and channel=_channel;
    return;
  end if;
  select phone into v_phone from public.parties where id=_party_id and business_id=_business_id and not is_archived and type in ('customer','both');
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Save an international phone number first'; end if;
  insert into public.party_reminder_consent(business_id,party_id,channel,phone) values(_business_id,_party_id,_channel,v_phone)
    on conflict(business_id,party_id,channel) do update set phone=excluded.phone,consented_at=now();
end $$;
revoke all on function public.set_party_reminder_consent(uuid,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.set_party_reminder_consent(uuid,uuid,text,boolean) to authenticated;

-- Claims are at-most-once per customer per Nepal calendar week across both channels.
-- Only a separately provisioned database worker may execute these procedures.
create function public.claim_external_reminders(_business_id uuid,_channels text[],_limit integer)
returns table(id uuid,channel text,phone text,business_name text)
language plpgsql security definer set search_path='' as $$
begin
  if _limit is null or _limit not between 1 and 10 or _channels is null or not (_channels <@ array['sms','whatsapp']::text[]) then
    raise exception 'Invalid claim'; end if;
  return query
  with candidates as (
    select distinct on(c.party_id) c.party_id,c.channel,c.phone,b.name,c.consented_at
    from public.party_reminder_consent c
    join public.parties p on p.id=c.party_id and p.business_id=c.business_id and p.phone=c.phone
    join public.businesses b on b.id=c.business_id
    where c.business_id=_business_id and c.channel=any(_channels) and not p.is_archived and p.type in ('customer','both')
      and p.current_balance_minor>0
      and exists(select 1 from public.sales s where s.business_id=c.business_id and s.party_id=c.party_id
        and s.sale_type='invoice' and s.status in ('unpaid','partial') and s.due_minor>0 and s.due_date<(now() at time zone 'Asia/Kathmandu')::date)
      and not exists(select 1 from public.external_reminder_attempts a where a.business_id=c.business_id and a.party_id=c.party_id
        and a.week_start=date_trunc('week',now() at time zone 'Asia/Kathmandu')::date)
    order by c.party_id,c.channel desc limit _limit
  ), claimed as (
    insert into public.external_reminder_attempts(business_id,party_id,channel,week_start,consented_at)
      select _business_id,c.party_id,c.channel,date_trunc('week',now() at time zone 'Asia/Kathmandu')::date,c.consented_at from candidates c
      on conflict(business_id,party_id,week_start) do nothing returning *
  )
  select a.id,a.channel,c.phone,c.name from claimed a join candidates c on c.party_id=a.party_id and c.channel=a.channel;
end $$;
revoke all on function public.claim_external_reminders(uuid,text[],integer) from public, anon, authenticated;

create function public.finish_external_reminder(_business_id uuid,_id uuid,_status text,_provider_id text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if _status not in ('accepted','uncertain') or (_status='accepted' and (_provider_id is null or _provider_id !~ '^(SM|MM)[0-9a-fA-F]{32}$')) then raise exception 'Invalid provider result'; end if;
  update public.external_reminder_attempts set status=_status,provider_id=case when _status='accepted' then _provider_id else null end
    where business_id=_business_id and id=_id and status='claimed';
  if not found then raise exception 'Invalid claim state'; end if;
end $$;
revoke all on function public.finish_external_reminder(uuid,uuid,text,text) from public, anon, authenticated;

-- A phone/identity change invalidates previously recorded consent.
create function public.invalidate_party_reminder_consent() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.phone is distinct from new.phone or old.type is distinct from new.type or old.is_archived is distinct from new.is_archived then
    delete from public.party_reminder_consent where party_id=old.id and business_id=old.business_id;
  end if;
  return new;
end $$;
revoke all on function public.invalidate_party_reminder_consent() from public, anon, authenticated;
create trigger invalidate_party_reminder_consent after update of phone,type,is_archived on public.parties
for each row execute function public.invalidate_party_reminder_consent();

-- Recheck a claimed recipient immediately before the network request.
create function public.read_external_reminder_claim(_business_id uuid,_id uuid)
returns table(id uuid,channel text,phone text,business_name text)
language sql security definer set search_path='' as $$
  select a.id,a.channel,c.phone,b.name
  from public.external_reminder_attempts a
  join public.party_reminder_consent c on c.business_id=a.business_id and c.party_id=a.party_id and c.channel=a.channel
  join public.parties p on p.id=c.party_id and p.business_id=c.business_id and p.phone=c.phone
  join public.businesses b on b.id=a.business_id
  where a.business_id=_business_id and a.id=_id and a.status='claimed' and a.consented_at=c.consented_at and not p.is_archived
    and p.type in ('customer','both') and p.current_balance_minor>0
    and exists(select 1 from public.sales s where s.business_id=a.business_id and s.party_id=a.party_id
      and s.sale_type='invoice' and s.status in ('unpaid','partial') and s.due_minor>0
      and s.due_date<(now() at time zone 'Asia/Kathmandu')::date);
$$;
revoke all on function public.read_external_reminder_claim(uuid,uuid) from public, anon, authenticated;
