-- Supabase business accounting hardening. Additive migration; do not rewrite history.
-- The original v7 statement inserted roles in a CTE and read the base table
-- in the same snapshot; a fresh database could miss all system role grants.
insert into public.role_permissions(role_id, permission_code)
select r.id,p.code from public.roles r cross join public.permissions p
where r.business_id is null and r.is_system and (
  r.key='owner'
  or (r.key='manager' and p.code not in ('staff:manage','settings:manage'))
  or (r.key='cashier' and p.code in ('dashboard:view','sales:read','sales:write','parties:read','parties:write','inventory:read','expenses:write','documents:manage'))
  or (r.key='accountant' and p.code in ('dashboard:view','profits:view','sales:read','purchases:read','expenses:read','expenses:write','parties:read','inventory:read','accounts:read','reports:view','reports:export','documents:manage'))
) on conflict do nothing;

-- Reversal operations are atomic, based on actual posted movements, and scoped to the tenant.
create or replace function public.reverse_business_document(
  _business_id uuid, _document_id uuid, _kind text, _cancel boolean default false, _note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_doc record;
  v_move record;
  v_balance bigint;
  v_refund_total bigint := 0;
  v_negative boolean;
  v_uid uuid := auth.uid();
  v_status text := case when _cancel then 'cancelled' else 'returned' end;
begin
  if _kind = 'sale' then
    if not public.has_business_permission(_business_id, 'sales:return') then raise exception 'Forbidden: sales:return'; end if;
    select id, party_id, status, sale_type, total_minor, paid_minor, due_minor, invoice_number as number
      into v_doc from public.sales where id = _document_id and business_id = _business_id for update;
  elsif _kind = 'purchase' and not _cancel then
    if not public.has_business_permission(_business_id, 'purchases:write') then raise exception 'Forbidden: purchases:write'; end if;
    select id, party_id, status, 'purchase'::text as sale_type, total_minor, paid_minor, due_minor, bill_number as number
      into v_doc from public.purchases where id = _document_id and business_id = _business_id for update;
  else raise exception 'Invalid reversal kind';
  end if;
  if not found then raise exception 'Document not found'; end if;
  if v_doc.status in ('returned','cancelled') then raise exception 'Document already reversed'; end if;
  if v_doc.sale_type = 'quotation' then
    if not _cancel then raise exception 'Quotation must be cancelled, not returned'; end if;
  else
    select allow_negative_stock into v_negative from public.business_settings where business_id = _business_id;
    -- Reverse only recorded stock movements, including non-tracked items correctly.
    for v_move in select product_id, quantity, unit_cost_minor from public.stock_movements
      where business_id = _business_id and reference_id = _document_id
      and movement_type = case when _kind = 'sale' then 'sale_out' else 'purchase_in' end
      order by product_id, id
    loop
      update public.products set current_stock = current_stock + case when _kind = 'sale' then v_move.quantity else -v_move.quantity end, updated_at = now()
      where id = v_move.product_id and business_id = _business_id
      and (_kind = 'sale' or coalesce(v_negative,false) or current_stock >= v_move.quantity);
      if not found then raise exception 'Insufficient stock or invalid product for reversal'; end if;
      insert into public.stock_movements(business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
      values (_business_id, v_move.product_id, case when _kind='sale' then 'sale_return_in' else 'purchase_return_out' end,
        v_move.quantity, v_move.unit_cost_minor, _kind||'_return', _document_id, _note, v_uid);
    end loop;
    if v_doc.party_id is not null and v_doc.due_minor <> 0 then
      update public.parties set current_balance_minor = current_balance_minor + case when _kind='sale' then -v_doc.due_minor else v_doc.due_minor end, updated_at=now()
      where id=v_doc.party_id and business_id=_business_id returning current_balance_minor into v_balance;
      if not found then raise exception 'Invalid document party'; end if;
      insert into public.ledger_entries(business_id,party_id,entry_type,reference_id,reference_number,debit_minor,credit_minor,running_balance_minor,note,created_by)
      values (_business_id,v_doc.party_id,_kind||'_return',_document_id,v_doc.number,
        case when _kind='purchase' then v_doc.due_minor else 0 end,
        case when _kind='sale' then v_doc.due_minor else 0 end,v_balance,_note,v_uid);
    end if;
    -- Refund each original account, including later payments posted to other accounts.
    for v_move in
      select a.account_id, sum(a.amount_minor)::bigint as amount
      from public.account_transactions a
      where a.business_id=_business_id and a.tx_type=case when _kind='sale' then 'inflow' else 'outflow' end
      and ((a.reference_type=_kind and a.reference_id=_document_id)
        or (a.reference_type='payment' and exists(select 1 from public.payments p where p.id=a.reference_id and p.business_id=_business_id
          and (case when _kind='sale' then p.sale_id else p.purchase_id end)=_document_id)))
      group by a.account_id order by a.account_id
    loop
      update public.business_accounts set current_balance_minor=current_balance_minor + case when _kind='sale' then -v_move.amount else v_move.amount end, updated_at=now()
        where id=v_move.account_id and business_id=_business_id;
      if not found then raise exception 'Invalid refund account'; end if;
      insert into public.account_transactions(business_id,account_id,tx_type,amount_minor,reference_type,reference_id,note,created_by)
        values (_business_id,v_move.account_id,case when _kind='sale' then 'outflow' else 'inflow' end,v_move.amount,_kind||'_return',_document_id,_note,v_uid);
      v_refund_total := v_refund_total + v_move.amount;
    end loop;
    if v_refund_total <> v_doc.paid_minor then raise exception 'Payment history mismatch; reconcile before reversal'; end if;
  end if;
  if _kind='sale' then
    update public.sales set status=v_status, updated_at=now() where id=_document_id and business_id=_business_id;
  else
    update public.purchases set status=v_status, updated_at=now() where id=_document_id and business_id=_business_id;
  end if;
  insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
    values (_business_id,v_uid,_kind||'.'||v_status,_kind,_document_id,jsonb_build_object('note',_note,'refunded_minor',v_refund_total));
  return _document_id;
end $$;

create or replace function public.record_business_expense_atomic(
  _business_id uuid, _title text, _amount_minor bigint, _account_id uuid default null,
  _category_id uuid default null, _payment_method text default 'cash', _vendor_name text default null,
  _reference_number text default null, _occurred_at timestamptz default now(), _notes text default null
) returns public.business_expenses language plpgsql security definer set search_path = public as $$
declare v_exp public.business_expenses;
begin
  if not public.has_business_permission(_business_id,'expenses:write') then raise exception 'Forbidden: expenses:write'; end if;
  if _amount_minor is null or _amount_minor <= 0 or length(trim(coalesce(_title,''))) not between 1 and 120 then raise exception 'Invalid expense'; end if;
  if _category_id is not null and not exists(select 1 from public.expense_categories where id=_category_id and business_id=_business_id) then raise exception 'Category not found in business'; end if;
  if _account_id is not null then
    update public.business_accounts set current_balance_minor=current_balance_minor-_amount_minor, updated_at=now()
      where id=_account_id and business_id=_business_id and not is_archived;
    if not found then raise exception 'Account not found in business'; end if;
  end if;
  insert into public.business_expenses(business_id,title,amount_minor,account_id,category_id,payment_method,vendor_name,reference_number,occurred_at,notes,created_by)
    values (_business_id,_title,_amount_minor,_account_id,_category_id,_payment_method,_vendor_name,_reference_number,_occurred_at,_notes,auth.uid()) returning * into v_exp;
  if _account_id is not null then
    insert into public.account_transactions(business_id,account_id,tx_type,amount_minor,reference_type,reference_id,note,occurred_at,created_by)
      values (_business_id,_account_id,'outflow',_amount_minor,'expense',v_exp.id,_title,_occurred_at,auth.uid());
  end if;
  insert into public.activity_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
    values (_business_id,auth.uid(),'expense.created','business_expense',v_exp.id,jsonb_build_object('amount_minor',_amount_minor));
  return v_exp;
end $$;

-- Route posted financial records through permission-checked RPCs instead of direct client edits.
drop policy if exists "sales write" on public.sales;
drop policy if exists "sales_items write" on public.sales_items;
drop policy if exists "invoices write" on public.invoices;
drop policy if exists "purchases write" on public.purchases;
drop policy if exists "purchase_items write" on public.purchase_items;
drop policy if exists "expenses write" on public.business_expenses;
drop policy if exists "payments write" on public.payments;
-- No legacy reversal endpoint can bypass the new refund/stock invariants.
revoke execute on function public.record_sale_return(uuid,uuid,text) from public, authenticated;
revoke execute on function public.reverse_business_document(uuid,uuid,text,boolean,text) from public;
revoke execute on function public.record_business_expense_atomic(uuid,text,bigint,uuid,uuid,text,text,text,timestamptz,text) from public;
grant execute on function public.reverse_business_document(uuid,uuid,text,boolean,text) to authenticated;
grant execute on function public.record_business_expense_atomic(uuid,text,bigint,uuid,uuid,text,text,text,timestamptz,text) to authenticated;

-- Only the business's actual owner may change membership and role assignment.
create or replace function public.is_business_owner(_business_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.businesses where id=_business_id and owner_id=auth.uid());
$$;
drop policy if exists "members write" on public.business_members;
create policy "owner manages members" on public.business_members for all to authenticated
  using (public.is_business_owner(business_id))
  with check (public.is_business_owner(business_id) and exists (
    select 1 from public.roles r where r.id=role_id and (r.business_id=business_members.business_id or (r.business_id is null and r.is_system))
    and (r.key <> 'owner' or business_members.user_id=auth.uid())
  ));
drop policy if exists "roles write" on public.roles;
create policy "owner manages roles" on public.roles for all to authenticated
  using (business_id is not null and public.is_business_owner(business_id))
  with check (business_id is not null and not is_system and public.is_business_owner(business_id));
drop policy if exists "role_perms read" on public.role_permissions;
create policy "tenant reads role permissions" on public.role_permissions for select to authenticated
  using (exists(select 1 from public.roles r where r.id=role_id and (r.business_id is null or public.is_business_member(r.business_id))));
create policy "owner manages custom role permissions" on public.role_permissions for all to authenticated
  using (exists(select 1 from public.roles r where r.id=role_id and r.business_id is not null and public.is_business_owner(r.business_id)))
  with check (exists(select 1 from public.roles r where r.id=role_id and r.business_id is not null and public.is_business_owner(r.business_id)));

-- Business storage is private and isolated from personal receipt paths.
drop policy if exists "attachments read" on public.business_attachments;
create policy "attachments read authorized" on public.business_attachments for select to authenticated
  using (public.has_business_permission(business_id,'documents:manage'));
alter table public.business_attachments add constraint business_attachment_path_scope
  check (split_part(storage_path,'/',1)='business' and split_part(storage_path,'/',2)=business_id::text and length(split_part(storage_path,'/',3))>0) not valid;
create policy "business receipt access" on storage.objects for all to authenticated
  using (bucket_id='receipts' and split_part(storage.objects.name,'/',1)='business' and exists (
    select 1 from public.businesses b where b.id::text=split_part(storage.objects.name,'/',2) and public.has_business_permission(b.id,'documents:manage')))
  with check (bucket_id='receipts' and split_part(storage.objects.name,'/',1)='business' and exists (
    select 1 from public.businesses b where b.id::text=split_part(storage.objects.name,'/',2) and public.has_business_permission(b.id,'documents:manage')));

-- Owner identity is immutable through ordinary client updates; transfer needs a dedicated audited process.
create or replace function public.protect_business_owner() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'Business ownership cannot be changed through this operation';
  end if;
  return new;
end $$;
create trigger protect_business_owner before update on public.businesses
for each row execute function public.protect_business_owner();

-- Ignore stale owner-role memberships created before the new assignment policy.
-- Staff administration is reserved to the actual owner; assigned staff still have operational roles.
create or replace function public.has_business_permission(_business_id uuid, _perm text)
returns boolean language sql stable security definer set search_path=public as $$
  select public.is_business_owner(_business_id) or (
    _perm <> 'staff:manage' and exists (
      select 1 from public.business_members bm
      join public.roles r on r.id=bm.role_id and (r.business_id is null or r.business_id=bm.business_id)
      join public.role_permissions rp on rp.role_id=r.id
      where bm.business_id=_business_id and bm.user_id=auth.uid() and bm.status='active'
        and r.key <> 'owner' and rp.permission_code=_perm
    )
  );
$$;

-- Opening balances and stock are recorded with their master record in the same transaction.
create or replace function public.record_business_opening() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if tg_table_name='parties' then
    if new.opening_balance_minor < 0 or new.current_balance_minor <> (case when new.opening_balance_type='payable' then -new.opening_balance_minor else new.opening_balance_minor end) then
      raise exception 'Invalid opening balance';
    end if;
    if new.current_balance_minor <> 0 then
      insert into public.ledger_entries(business_id,party_id,entry_type,debit_minor,credit_minor,running_balance_minor,note,created_by)
        values (new.business_id,new.id,'opening',greatest(new.current_balance_minor,0),greatest(-new.current_balance_minor,0),new.current_balance_minor,'Opening balance',auth.uid());
    end if;
  elsif tg_table_name='products' then
    if new.current_stock < 0 or (not new.track_inventory and new.current_stock <> 0) then raise exception 'Invalid opening stock'; end if;
    if new.current_stock > 0 then
      insert into public.stock_movements(business_id,product_id,movement_type,quantity,unit_cost_minor,reference_type,note,created_by)
        values (new.business_id,new.id,'opening',new.current_stock,new.purchase_price_minor,'opening','Opening stock',auth.uid());
    end if;
  elsif tg_table_name='business_accounts' then
    if new.current_balance_minor <> new.opening_balance_minor then raise exception 'Invalid opening account balance'; end if;
    if new.current_balance_minor <> 0 then
      insert into public.account_transactions(business_id,account_id,tx_type,amount_minor,reference_type,note,created_by)
        values(new.business_id,new.id,'opening',abs(new.current_balance_minor),'opening','Opening account balance',auth.uid());
    end if;
  end if;
  return new;
end $$;
create trigger business_party_opening after insert on public.parties for each row execute function public.record_business_opening();
create trigger business_product_opening after insert on public.products for each row execute function public.record_business_opening();
create trigger business_account_opening after insert on public.business_accounts for each row execute function public.record_business_opening();

-- Prevent direct authenticated mutation of stored accounting balances. SECURITY DEFINER RPCs retain access.
create or replace function public.protect_business_accounting_state() returns trigger
language plpgsql set search_path=public as $$
begin
  if tg_op='DELETE' then
    if current_user in ('authenticated','anon') then raise exception 'Archive instead of deleting financial master records'; end if;
    return old;
  end if;
  if new.business_id is distinct from old.business_id then raise exception 'Business scope is immutable'; end if;
  if current_user in ('authenticated','anon') then
    if tg_table_name='products' then
      if new.current_stock is distinct from old.current_stock or new.track_inventory is distinct from old.track_inventory then raise exception 'Use stock adjustment workflow'; end if;
    elsif tg_table_name='parties' then
      if new.current_balance_minor is distinct from old.current_balance_minor or new.opening_balance_minor is distinct from old.opening_balance_minor or new.opening_balance_type is distinct from old.opening_balance_type then raise exception 'Use party payment workflow'; end if;
    elsif tg_table_name='business_accounts' then
      if new.current_balance_minor is distinct from old.current_balance_minor or new.opening_balance_minor is distinct from old.opening_balance_minor then raise exception 'Use account transaction workflow'; end if;
    elsif tg_table_name='account_transactions' then
      if (to_jsonb(new)-'reconciled') is distinct from (to_jsonb(old)-'reconciled') then raise exception 'Only reconciliation status may be changed'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger protect_product_stock before update or delete on public.products for each row execute function public.protect_business_accounting_state();
create trigger protect_party_balance before update or delete on public.parties for each row execute function public.protect_business_accounting_state();
create trigger protect_account_balance before update or delete on public.business_accounts for each row execute function public.protect_business_accounting_state();
create trigger protect_account_transactions before update or delete on public.account_transactions for each row execute function public.protect_business_accounting_state();
drop policy if exists "stock_mov write" on public.stock_movements;
drop policy if exists "ledger write" on public.ledger_entries;
drop policy if exists "acc_tx write" on public.account_transactions;
create policy "account reconciliation" on public.account_transactions for update to authenticated
  using (public.has_business_permission(business_id,'accounts:write')) with check (public.has_business_permission(business_id,'accounts:write'));

create or replace function public.adjust_business_stock_atomic(_business_id uuid,_product_id uuid,_direction text,_quantity numeric,_unit_cost_minor bigint default null,_note text default null)
returns numeric language plpgsql security definer set search_path=public as $$
declare v_prod public.products; v_next numeric;
begin
  if not public.has_business_permission(_business_id,'inventory:write') then raise exception 'Forbidden: inventory:write'; end if;
  if _direction not in ('in','out') or _direction is null or _quantity is null or _quantity<=0 or _quantity<>round(_quantity,3) or _unit_cost_minor<0 then raise exception 'Invalid stock adjustment'; end if;
  select * into v_prod from public.products where id=_product_id and business_id=_business_id and not is_archived and track_inventory for update;
  if not found then raise exception 'Tracked product not found'; end if;
  v_next:=v_prod.current_stock+case when _direction='in' then _quantity else -_quantity end;
  if v_next<0 then raise exception 'Insufficient stock'; end if;
  update public.products set current_stock=v_next,updated_at=now() where id=_product_id and business_id=_business_id;
  insert into public.stock_movements(business_id,product_id,movement_type,quantity,unit_cost_minor,reference_type,note,created_by)
    values(_business_id,_product_id,case when _direction='in' then 'adjustment_in' else 'adjustment_out' end,_quantity,coalesce(_unit_cost_minor,v_prod.purchase_price_minor),'adjustment',_note,auth.uid());
  if v_next<=v_prod.min_stock_threshold then
    insert into public.business_notifications(business_id,recipient_user_id,type,channel,delivery_status,title,body,entity_type,entity_id)
    values(_business_id,auth.uid(),'low_stock','in_app','delivered','Low stock: '||v_prod.name,'Remaining stock: '||v_next||' '||v_prod.unit,'product',_product_id);
  end if;
  return v_next;
end $$;
revoke execute on function public.adjust_business_stock_atomic(uuid,uuid,text,numeric,bigint,text) from public;
grant execute on function public.adjust_business_stock_atomic(uuid,uuid,text,numeric,bigint,text) to authenticated;
