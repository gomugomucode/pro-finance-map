-- Capture the counterparty identity at document creation. No historical backfill:
-- a current master record cannot establish the original invoice's PAN/VAT.
create table public.vat_identity_snapshots (
  business_id uuid not null references public.businesses(id) on delete cascade,
  document_kind text not null check(document_kind in ('sale','purchase')),
  document_id uuid not null,
  document_at timestamptz not null,
  party_name text,
  tax_id text,
  captured_at timestamptz not null default now(),
  primary key(document_kind,document_id)
);
create index vat_identity_business_date_idx on public.vat_identity_snapshots(business_id,document_at);
alter table public.vat_identity_snapshots enable row level security;
revoke all on public.vat_identity_snapshots from public, anon, authenticated;

create function public.capture_vat_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_name text; v_tax text; v_at timestamptz; v_kind text;
begin
  if tg_table_name='sales' then
    if new.sale_type<>'invoice' then return new; end if;
    v_at:=new.issued_at; v_kind:='sale';
  elsif tg_table_name='purchases' then
    v_at:=new.billed_at; v_kind:='purchase';
  else raise exception 'Unexpected VAT document table'; end if;
  select p.name,p.tax_number into v_name,v_tax from public.parties p
    where p.id=new.party_id and p.business_id=new.business_id;
  insert into public.vat_identity_snapshots(business_id,document_kind,document_id,document_at,party_name,tax_id)
    values(new.business_id,v_kind,new.id,v_at,v_name,v_tax);
  return new;
end $$;
revoke all on function public.capture_vat_identity() from public, anon, authenticated;
create trigger capture_sale_vat_identity after insert on public.sales for each row execute function public.capture_vat_identity();
create trigger capture_purchase_vat_identity after insert on public.purchases for each row execute function public.capture_vat_identity();

create function public.read_vat_identity_snapshots(_business_id uuid,_from timestamptz default null,_to timestamptz default null)
returns table(id uuid, document_kind text, party_name text, tax_id text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.has_business_permission(_business_id,'reports:view')
    then raise exception 'Forbidden: reports:view required'; end if;
  if _from is not null and _to is not null and _from>_to then raise exception 'Invalid date range'; end if;
  return query select v.document_id,v.document_kind,v.party_name,v.tax_id
    from public.vat_identity_snapshots v
    where v.business_id=_business_id and (_from is null or v.document_at>=_from) and (_to is null or v.document_at<=_to);
end $$;
revoke all on function public.read_vat_identity_snapshots(uuid,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.read_vat_identity_snapshots(uuid,timestamptz,timestamptz) to authenticated;
