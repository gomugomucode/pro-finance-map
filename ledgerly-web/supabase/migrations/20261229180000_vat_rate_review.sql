-- Aggregate posted line rates for reconciliation only. A zero rate is not enough
-- to determine exempt/export treatment, and recorded purchase tax is not input credit.
create function public.read_vat_rate_review(_business_id uuid,_from timestamptz default null,_to timestamptz default null)
returns table(id text, local_day text, document_kind text, rate_bps integer, line_count bigint, line_base_minor numeric, tax_minor numeric, documents_with_discount bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.has_business_permission(_business_id,'reports:view')
    then raise exception 'Forbidden: reports:view required'; end if;
  if _from is not null and _to is not null and _from>_to then raise exception 'Invalid date range'; end if;
  return query
  with lines as (
    select (s.issued_at at time zone 'Asia/Kathmandu')::date as local_date,'sale'::text kind,
      i.tax_rate_bps rate,i.line_total_minor-i.tax_minor base,i.tax_minor tax,s.id doc,s.discount_minor discount
    from public.sales s join public.sales_items i on i.sale_id=s.id
    where s.business_id=_business_id and s.sale_type='invoice' and s.status in ('paid','partial','unpaid')
      and (_from is null or s.issued_at>=_from) and (_to is null or s.issued_at<=_to)
    union all
    select (p.billed_at at time zone 'Asia/Kathmandu')::date,'purchase'::text,
      i.tax_rate_bps,i.line_total_minor-i.tax_minor,i.tax_minor,p.id,p.discount_minor
    from public.purchases p join public.purchase_items i on i.purchase_id=p.id
    where p.business_id=_business_id and p.status in ('paid','partial','unpaid')
      and (_from is null or p.billed_at>=_from) and (_to is null or p.billed_at<=_to)
  )
  select local_date::text||':'||kind||':'||rate::text,local_date::text,kind,rate,count(*),sum(base),sum(tax),count(distinct doc) filter(where discount>0)
    from lines group by local_date,kind,rate;
end $$;
revoke all on function public.read_vat_rate_review(uuid,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.read_vat_rate_review(uuid,timestamptz,timestamptz) to authenticated;
