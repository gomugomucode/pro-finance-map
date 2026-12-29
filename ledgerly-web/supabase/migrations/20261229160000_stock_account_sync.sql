-- Extend idempotent journal without changing existing request identities.
alter table public.business_write_requests drop constraint business_write_requests_kind_check;
alter table public.business_write_requests add constraint business_write_requests_kind_check check(kind in ('purchase','expense','sale','payment','stock','transfer','cash'));
create or replace function public.sync_business_write(_business_id uuid,_request_id uuid,_kind text,_payload jsonb)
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
  elsif _kind='sale' then v_permission:='sales';
  elsif _kind='payment' then v_permission:='parties';
  elsif _kind='stock' then v_permission:='inventory';
  elsif _kind in ('transfer','cash') then v_permission:='accounts';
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
  elsif _kind='sale' then
    if jsonb_typeof(_payload->'items') is distinct from 'array' then raise exception 'Invalid sale items'; end if;
    if jsonb_array_length(_payload->'items') not between 1 and 250 then raise exception 'Invalid sale items'; end if;
    v_id:=public.record_business_sale(_business_id,(_payload->>'party_id')::uuid,_payload->'items',
      (_payload->>'discount_minor')::bigint,(_payload->>'paid_minor')::bigint,_payload->>'payment_method',
      (_payload->>'account_id')::uuid,now(),(_payload->>'due_date')::date,_payload->>'notes',_payload->>'sale_type');
  elsif _kind='payment' then
    v_id:=public.record_party_payment(_business_id,(_payload->>'party_id')::uuid,_payload->>'direction',
      (_payload->>'amount_minor')::bigint,(_payload->>'account_id')::uuid,(_payload->>'sale_id')::uuid,
      (_payload->>'purchase_id')::uuid,_payload->>'payment_method',_payload->>'reference_number',_payload->>'note',now());
  elsif _kind='stock' then
    -- Do not let the queue supply a stock movement cost or an accounting date.
    perform public.adjust_business_stock_atomic(_business_id,(_payload->>'product_id')::uuid,
      _payload->>'direction',(_payload->>'quantity')::numeric,null,_payload->>'note');
    v_id:=_request_id; -- confirmation receipt for a canonical RPC that returns stock, not a document
  elsif _kind='transfer' then
    v_id:=public.record_account_transfer(_business_id,(_payload->>'from_account_id')::uuid,
      (_payload->>'to_account_id')::uuid,(_payload->>'amount_minor')::bigint,_payload->>'note',now());
  elsif _kind='cash' then
    v_id:=public.record_business_manual_tx(_business_id,(_payload->>'account_id')::uuid,
      _payload->>'tx_type',(_payload->>'amount_minor')::bigint,_payload->>'note');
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

