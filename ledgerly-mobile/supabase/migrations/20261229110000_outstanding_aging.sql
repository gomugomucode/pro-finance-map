-- One consistent, permission-checked snapshot of current invoice/bill dues.
create or replace function public.get_business_outstanding_aging(_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb; v_today date := (now() at time zone 'Asia/Kathmandu')::date;
begin
  if auth.uid() is null or not public.has_business_permission(_business_id,'reports:view') then
    raise exception 'Forbidden: reports:view required';
  end if;
  select coalesce(jsonb_agg(to_jsonb(d) order by d.kind,d.due_date nulls last,d.id),'[]'::jsonb)
  into v_rows from (
    select * from (
      select 'receivable'::text as kind,s.id,s.invoice_number as number,
        coalesce(p.name,'Walk-in customer') as party,s.due_date::text as due_date,
        s.due_minor::text as amount_minor
      from public.sales s left join public.parties p on p.id=s.party_id and p.business_id=s.business_id
      where s.business_id=_business_id and s.sale_type='invoice' and s.status in ('unpaid','partial') and s.due_minor>0
      union all
      select 'payable'::text,b.id,b.bill_number,coalesce(p.name,'Direct supplier'),b.due_date::text,b.due_minor::text
      from public.purchases b left join public.parties p on p.id=b.party_id and p.business_id=b.business_id
      where b.business_id=_business_id and b.purchase_type='bill' and b.status in ('unpaid','partial') and b.due_minor>0
    ) open_docs limit 5001
  ) d;
  if jsonb_array_length(v_rows)>5000 then raise exception 'Outstanding report exceeds 5,000 documents; use a paginated report'; end if;
  return jsonb_build_object('as_of',v_today::text,'documents',v_rows);
end; $$;
revoke all on function public.get_business_outstanding_aging(uuid) from public, anon, authenticated;
grant execute on function public.get_business_outstanding_aging(uuid) to authenticated;
