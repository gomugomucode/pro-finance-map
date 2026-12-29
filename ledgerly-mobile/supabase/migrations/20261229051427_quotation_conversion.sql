-- Convert a draft quotation atomically, using the existing invoice accounting RPC.
-- A linked invoice retains the original quotation; the quotation is closed without
-- posting a reversal because quotations have no stock, cash or ledger movements.
create or replace function public.convert_business_quotation(
  _business_id uuid,
  _quotation_id uuid,
  _paid_minor bigint default 0,
  _payment_method text default 'credit',
  _account_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_quote public.sales%rowtype;
  v_items jsonb;
  v_invoice uuid;
  v_account_type text;
begin
  if auth.uid() is null or not public.has_business_permission(_business_id,'sales:write') then
    raise exception 'Forbidden: sales:write';
  end if;
  select * into v_quote from public.sales
    where id=_quotation_id and business_id=_business_id and sale_type='quotation' for update;
  if not found then raise exception 'Quotation not found'; end if;
  -- Row lock makes repeat requests safe even if a network response is lost.
  select id into v_invoice from public.sales where business_id=_business_id
    and parent_sale_id=_quotation_id and sale_type='invoice';
  if found then return v_invoice; end if;
  if v_quote.status <> 'draft' or v_quote.paid_minor <> 0 then raise exception 'Quotation is not open'; end if;
  if _paid_minor is null or _paid_minor < 0 or _paid_minor > v_quote.total_minor then
    raise exception 'Invalid payment amount';
  end if;
  if _paid_minor = 0 then
    if _payment_method is distinct from 'credit' or _account_id is not null then
      raise exception 'Unpaid conversion requires credit and no account';
    end if;
  else
    v_account_type := case _payment_method when 'cash' then 'cash' when 'bank_transfer' then 'bank' when 'qr_wallet' then 'wallet' else null end;
    if v_account_type is null or not exists (
      select 1 from public.business_accounts where id=_account_id and business_id=_business_id
        and account_type=v_account_type and not is_archived
    ) then raise exception 'Payment account does not match method'; end if;
  end if;
  if exists (select 1 from public.sales_items i join public.products p on p.id=i.product_id
    where i.sale_id=v_quote.id and (p.business_id<>_business_id or p.is_archived)) then
    raise exception 'Quotation contains an unavailable product';
  end if;
  select jsonb_agg(jsonb_build_object(
    'product_id',product_id,'item_name',item_name,'quantity',quantity,
    'unit_price_minor',unit_price_minor,'discount_minor',discount_minor,'tax_rate_bps',tax_rate_bps
  ) order by product_id,id) into v_items from public.sales_items where sale_id=v_quote.id;
  v_invoice := public.record_business_sale(_business_id,v_quote.party_id,v_items,
    v_quote.discount_minor,_paid_minor,_payment_method,_account_id,now(),v_quote.due_date,v_quote.notes,'invoice');
  if not exists(select 1 from public.sales where id=v_invoice and total_minor=v_quote.total_minor) then
    raise exception 'Quotation total changed';
  end if;
  update public.sales set parent_sale_id=v_quote.id where id=v_invoice and business_id=_business_id;
  update public.sales set status='cancelled',updated_at=now() where id=v_quote.id;
  insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
    values(_business_id,auth.uid(),'quotation.converted','sale',v_quote.id,jsonb_build_object('invoice_id',v_invoice));
  return v_invoice;
end $$;
revoke all on function public.convert_business_quotation(uuid,uuid,bigint,text,uuid) from public, authenticated;
grant execute on function public.convert_business_quotation(uuid,uuid,bigint,text,uuid) to authenticated;
