-- Owner-controlled, expiring, immutable statement snapshots.
create table public.party_statement_shares (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table public.party_statement_shares enable row level security;
revoke all on public.party_statement_shares from public, anon, authenticated;
create index party_statement_shares_party_idx on public.party_statement_shares(business_id,party_id,created_at desc);

create function public.create_party_statement_share(_business_id uuid,_party_id uuid,_token_hash text,_days integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_snapshot jsonb; v_count integer;
begin
  if not public.is_business_owner(_business_id) then raise exception 'Only the business owner can share statements'; end if;
  if _token_hash is null or _token_hash !~ '^[0-9a-f]{64}$' or _days is null or _days not in (1,3,7) then raise exception 'Invalid share options'; end if;
  -- Serialize share creation to bound active links, and use one statement snapshot
  -- for the balance and entries (no partial results or mismatched concurrent reads).
  perform 1 from public.parties where id=_party_id and business_id=_business_id for update;
  if not found then raise exception 'Party not found'; end if;
  delete from public.party_statement_shares where business_id=_business_id and party_id=_party_id and (expires_at<=now() or revoked_at is not null);
  if (select count(*) from public.party_statement_shares where business_id=_business_id and party_id=_party_id)>=10 then raise exception 'Revoke an existing link first'; end if;
  select count(*) into v_count from (select 1 from public.ledger_entries where business_id=_business_id and party_id=_party_id limit 501) e;
  if v_count>500 then raise exception 'Statement exceeds 500 entries; use private CSV export instead'; end if;
  select jsonb_build_object(
    'business',b.name,'party',p.name,'currency',coalesce(s.currency,'NPR'),
    'generated_at',now(),'balance_minor',p.current_balance_minor::text,
    'entries',coalesce((select jsonb_agg(jsonb_build_object(
      'date',e.occurred_at,'type',e.entry_type,'debit_minor',e.debit_minor::text,
      'credit_minor',e.credit_minor::text) order by e.occurred_at,e.id)
      from (select * from public.ledger_entries where business_id=_business_id and party_id=_party_id order by occurred_at,id limit 501) e),'[]'::jsonb)
  ) into v_snapshot
  from public.parties p join public.businesses b on b.id=p.business_id
  left join public.business_settings s on s.business_id=b.id
  where p.id=_party_id and p.business_id=_business_id;
  if jsonb_array_length(v_snapshot->'entries')>500 then raise exception 'Statement exceeds 500 entries; use private CSV export instead'; end if;
  insert into public.party_statement_shares(business_id,party_id,token_hash,snapshot,expires_at)
    values(_business_id,_party_id,_token_hash,v_snapshot,now()+make_interval(days=>_days)) returning id into v_id;
  return v_id;
end; $$;

create function public.list_party_statement_shares(_business_id uuid,_party_id uuid)
returns table(id uuid,created_at timestamptz,expires_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_business_owner(_business_id) then raise exception 'Only the business owner can manage statement links'; end if;
  return query select s.id,s.created_at,s.expires_at from public.party_statement_shares s
  where s.business_id=_business_id and s.party_id=_party_id and s.revoked_at is null and s.expires_at>now() order by s.created_at desc;
end; $$;

create function public.revoke_party_statement_share(_business_id uuid,_party_id uuid,_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_business_owner(_business_id) then raise exception 'Only the business owner can manage statement links'; end if;
  update public.party_statement_shares set revoked_at=now(),snapshot='{}'::jsonb where id=_id and business_id=_business_id and party_id=_party_id and revoked_at is null;
end; $$;

-- The caller must present the original random token, not the stored digest.
create function public.read_party_statement_share(_token text)
returns jsonb language sql stable security definer set search_path='' as $$
  select snapshot from public.party_statement_shares
  where _token ~ '^[0-9a-f]{64}$' and token_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(_token,'UTF8')),'hex')
  and revoked_at is null and expires_at>now();
$$;
revoke all on function public.create_party_statement_share(uuid,uuid,text,integer) from public, anon, authenticated;
revoke all on function public.list_party_statement_shares(uuid,uuid) from public, anon, authenticated;
revoke all on function public.revoke_party_statement_share(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.read_party_statement_share(text) from public, anon, authenticated;
grant execute on function public.create_party_statement_share(uuid,uuid,text,integer) to authenticated;
grant execute on function public.list_party_statement_shares(uuid,uuid) to authenticated;
grant execute on function public.revoke_party_statement_share(uuid,uuid,uuid) to authenticated;
grant execute on function public.read_party_statement_share(text) to anon, authenticated;
