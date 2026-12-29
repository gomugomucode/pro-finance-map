-- Operational posting lock using UTC dates (Gregorian fiscal boundaries).
-- No existing periods are automatically locked and no records are rewritten.
create table public.business_period_state (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  closed_through date,
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);
create table public.business_period_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  revision integer not null check (revision > 0),
  action text not null check (action in ('lock','reopen')),
  previous_through date,
  closed_through date,
  reason text not null check (length(trim(reason)) between 5 and 500),
  actor_user_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, revision)
);
alter table public.business_period_state enable row level security;
alter table public.business_period_events enable row level security;
create policy "period state read" on public.business_period_state for select to authenticated
  using (public.has_business_permission(business_id,'reports:view') or public.has_business_permission(business_id,'settings:manage'));
create policy "period history read" on public.business_period_events for select to authenticated
  using (public.has_business_permission(business_id,'settings:manage'));
revoke all on public.business_period_state, public.business_period_events from public, anon, authenticated;
grant select on public.business_period_state, public.business_period_events to authenticated;

insert into public.business_period_state(business_id) select id from public.businesses;
create function public.initialize_business_period() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.business_period_state(business_id) values (new.id);
  return new;
end $$;
revoke execute on function public.initialize_business_period() from public, authenticated;
create trigger initialize_business_period after insert on public.businesses
  for each row execute function public.initialize_business_period();

-- Shared row locks permit concurrent postings, but an owner closing the period
-- must wait for all in-flight postings. At higher isolation, concurrent state
-- changes fail with a serialization error instead of checking stale state.
create function public.business_posting_cutoff(_business_id uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare v_cutoff date;
begin
  select closed_through into v_cutoff from public.business_period_state
    where business_id=_business_id for share;
  if not found then
    raise exception 'Accounting period state unavailable';
  end if;
  return v_cutoff;
end $$;
revoke execute on function public.business_posting_cutoff(uuid) from public, authenticated;

create function public.set_business_period_lock(_business_id uuid, _through date, _expected_revision integer, _reason text)
returns public.business_period_state
language plpgsql security definer set search_path = '' as $$
declare v_state public.business_period_state; v_prior date; v_month integer;
begin
  if auth.uid() is null or not exists(select 1 from public.businesses where id=_business_id and owner_id=auth.uid())
    then raise exception 'Forbidden: only the business owner can change the accounting lock'; end if;
  if _expected_revision is null or _reason is null or length(trim(_reason)) not between 5 and 500
    then raise exception 'A reason and current revision are required'; end if;
  select * into v_state from public.business_period_state where business_id=_business_id for update;
  if not found then raise exception 'Accounting period state unavailable'; end if;
  if v_state.revision <> _expected_revision then raise exception 'Accounting lock changed; refresh before trying again'; end if;
  v_prior := v_state.closed_through;
  if _through is null then
    if v_prior is null then raise exception 'Accounting period is already open'; end if;
  else
    select fiscal_year_start_month into v_month from public.business_settings where business_id=_business_id;
    if v_month is null or not isfinite(_through) or _through >= (now() at time zone 'UTC')::date
      or extract(day from (_through+1)) <> 1 or extract(month from (_through+1)) <> v_month
      then raise exception 'Choose the end of a completed configured fiscal year'; end if;
    if v_prior is not null and _through <= v_prior then raise exception 'Lock must extend the existing cutoff; reopen to correct it'; end if;
  end if;
  update public.business_period_state set closed_through=_through, revision=revision+1, updated_at=now()
    where business_id=_business_id returning * into v_state;
  insert into public.business_period_events(business_id,revision,action,previous_through,closed_through,reason,actor_user_id)
    values (_business_id,v_state.revision,case when _through is null then 'reopen' else 'lock' end,v_prior,_through,trim(_reason),auth.uid());
  return v_state;
end $$;
revoke execute on function public.set_business_period_lock(uuid,date,integer,text) from public;
grant execute on function public.set_business_period_lock(uuid,date,integer,text) to authenticated;

-- Posted documents, money/stock movements and ledger entries cannot be inserted,
-- deleted, moved into or out of a locked date range. Future-dated payments may
-- update only the settlement fields of a prior-period invoice/bill.
create function public.enforce_business_posting_date() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_new jsonb; v_old_date date; v_new_date date; v_cutoff date; v_business uuid;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_business := coalesce((v_old->>'business_id')::uuid,(v_new->>'business_id')::uuid);
  if tg_op='UPDATE' and (v_new->>'business_id') is distinct from (v_old->>'business_id') then
    raise exception 'Financial record tenant cannot be changed';
  end if;
  -- In a permitted whole-business cascade the parent and its guard row may be gone.
  if tg_op='DELETE' and not exists(select 1 from public.businesses where id=v_business) then return old; end if;
  v_cutoff := public.business_posting_cutoff(v_business);
  if v_cutoff is null then if tg_op='DELETE' then return old; else return new; end if; end if;
  v_old_date := ((v_old->>tg_argv[0])::timestamptz at time zone 'UTC')::date;
  v_new_date := ((v_new->>tg_argv[0])::timestamptz at time zone 'UTC')::date;
  -- Quotations are unposted proposals. Their conversion posts a separate current invoice.
  if tg_table_name='sales' and coalesce(v_old->>'sale_type','quotation')='quotation'
      and coalesce(v_new->>'sale_type','quotation')='quotation' then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  if tg_op='UPDATE' and tg_table_name in ('sales','purchases') and v_old_date <= v_cutoff
     and v_old_date = v_new_date
     and (v_old - ARRAY['paid_minor','due_minor','status','updated_at']) = (v_new - ARRAY['paid_minor','due_minor','status','updated_at'])
     and (v_old->>'status') in ('unpaid','partial')
     and (v_new->>'paid_minor')::bigint > (v_old->>'paid_minor')::bigint
     and (v_old->>'paid_minor')::bigint + (v_old->>'due_minor')::bigint = (v_old->>'total_minor')::bigint
     and (v_new->>'paid_minor')::bigint + (v_new->>'due_minor')::bigint = (v_old->>'total_minor')::bigint
     and (v_new->>'status') = (case when (v_new->>'due_minor')::bigint=0 then 'paid' else 'partial' end)
     -- Require the actual new, open-period payment already inserted by the atomic RPC.
     and exists(select 1 from public.payments p where p.business_id=v_business
       and (case when tg_table_name='sales' then p.sale_id else p.purchase_id end)=(v_old->>'id')::uuid
       and p.amount_minor=(v_new->>'paid_minor')::bigint-(v_old->>'paid_minor')::bigint
       and (p.paid_at at time zone 'UTC')::date>v_cutoff
       and p.created_at=now()) then return new;
  end if;
  if v_old_date <= v_cutoff or v_new_date <= v_cutoff then
    raise exception 'Accounting period locked through % (UTC); use an open date or request owner review',v_cutoff;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke execute on function public.enforce_business_posting_date() from public, authenticated;
create trigger period_sales before insert or update or delete on public.sales for each row execute function public.enforce_business_posting_date('issued_at');
create trigger period_purchases before insert or update or delete on public.purchases for each row execute function public.enforce_business_posting_date('billed_at');
create trigger period_expenses before insert or update or delete on public.business_expenses for each row execute function public.enforce_business_posting_date('occurred_at');
create trigger period_payments before insert or update or delete on public.payments for each row execute function public.enforce_business_posting_date('paid_at');
create trigger period_accounts before insert or update or delete on public.account_transactions for each row execute function public.enforce_business_posting_date('occurred_at');
create trigger period_ledger before insert or update or delete on public.ledger_entries for each row execute function public.enforce_business_posting_date('occurred_at');
create trigger period_stock before insert or update or delete on public.stock_movements for each row execute function public.enforce_business_posting_date('created_at');

-- Guard dependent line items/invoice snapshots (including cascades from deleting a product).
create function public.enforce_business_document_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_row jsonb; v_parent uuid; v_business uuid; v_date date; v_quotation boolean; v_cutoff date; v_second jsonb;
begin
  if tg_op='INSERT' then v_row:=to_jsonb(new); else v_row:=to_jsonb(old); end if;
  if tg_op='UPDATE' then
    v_second:=to_jsonb(new);
    if coalesce(v_row->>'sale_id',v_row->>'purchase_id') is distinct from coalesce(v_second->>'sale_id',v_second->>'purchase_id')
      then raise exception 'Document line parent cannot be changed'; end if;
  end if;
  if tg_table_name='purchase_items' then
    v_parent:=(v_row->>'purchase_id')::uuid;
    select business_id,(billed_at at time zone 'UTC')::date,false into v_business,v_date,v_quotation from public.purchases where id=v_parent;
  else
    v_parent:=(v_row->>'sale_id')::uuid;
    select business_id,(issued_at at time zone 'UTC')::date,sale_type='quotation' into v_business,v_date,v_quotation from public.sales where id=v_parent;
  end if;
  if found and not v_quotation then
    v_cutoff:=public.business_posting_cutoff(v_business);
    if v_date<=v_cutoff then raise exception 'Accounting period locked through % (UTC)',v_cutoff; end if;
  end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke execute on function public.enforce_business_document_child() from public, authenticated;
create trigger period_sale_items before insert or update or delete on public.sales_items for each row execute function public.enforce_business_document_child();
create trigger period_purchase_items before insert or update or delete on public.purchase_items for each row execute function public.enforce_business_document_child();
create trigger period_invoice_snapshot before insert or update or delete on public.invoices for each row execute function public.enforce_business_document_child();

-- No deleting a locked business, bypassing the history via its CASCADE.
create function public.prevent_closed_business_deletion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.business_posting_cutoff(old.id) is not null then raise exception 'Accounting period is locked; business cannot be deleted'; end if;
  return old;
end $$;
revoke execute on function public.prevent_closed_business_deletion() from public, authenticated;
create trigger prevent_closed_business_deletion before delete on public.businesses for each row execute function public.prevent_closed_business_deletion();

-- Changing the stored currency or fiscal calendar while a lock is active would
-- make historical reports ambiguous. Review and reopen before such changes.
create function public.prevent_locked_period_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_business uuid; v_cutoff date;
begin
  if tg_op='INSERT' then v_business:=new.business_id; else v_business:=old.business_id; end if;
  if tg_op='DELETE' and not exists(select 1 from public.businesses where id=v_business) then return old; end if;
  if tg_op='UPDATE' and old.business_id is distinct from new.business_id then raise exception 'Settings tenant cannot be changed'; end if;
  if tg_op='UPDATE' and old.currency=new.currency and old.fiscal_year_start_month=new.fiscal_year_start_month then return new; end if;
  v_cutoff:=public.business_posting_cutoff(v_business);
  if v_cutoff is not null then raise exception 'Reopen accounting periods before changing currency or fiscal calendar'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke execute on function public.prevent_locked_period_settings() from public, authenticated;
create trigger period_settings before insert or update or delete on public.business_settings for each row execute function public.prevent_locked_period_settings();


-- RLS and row triggers do not apply to TRUNCATE. Remove that privilege from
-- app roles even where hosted default privileges originally granted it.
revoke truncate on public.businesses, public.business_settings, public.parties, public.products,
  public.business_accounts, public.sales, public.sales_items, public.invoices,
  public.purchases, public.purchase_items, public.business_expenses, public.payments,
  public.account_transactions, public.ledger_entries, public.stock_movements,
  public.business_period_state, public.business_period_events
  from public, anon, authenticated;
