-- Business RPC input and workspace integrity guards. Existing signatures retained.

create or replace function public.record_business_sale(
  _business_id uuid,
  _party_id uuid,
  _items jsonb,
  _discount_minor bigint default 0,
  _paid_minor bigint default 0,
  _payment_method text default 'cash',
  _account_id uuid default null,
  _issued_at timestamptz default now(),
  _due_date date default null,
  _notes text default null,
  _sale_type text default 'invoice'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.business_settings%rowtype;
  v_inv_no text;
  v_sale_id uuid;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty numeric(14,3);
  v_unit_price bigint;
  v_item_disc bigint;
  v_tax_bps integer;
  v_line_base bigint;
  v_line_tax bigint;
  v_line_total bigint;
  v_subtotal bigint := 0;
  v_tax_total bigint := 0;
  v_total bigint := 0;
  v_due bigint := 0;
  v_status text;
  v_party_bal bigint;
begin
  if not public.has_business_permission(_business_id, 'sales:write') then
    raise exception 'Forbidden: missing sales:write permission';
  end if;
  if _discount_minor is null or _discount_minor < 0 or _paid_minor is null or _paid_minor < 0 then
    raise exception 'Discount and payment must be nonnegative';
  end if;
  if _items is null or jsonb_typeof(_items) <> 'array' then raise exception 'Items must be an array'; end if;
  if jsonb_array_length(_items) = 0 then raise exception 'At least one item is required'; end if;
  if _party_id is not null and not exists (
    select 1 from public.parties where id = _party_id and business_id = _business_id and not is_archived
  ) then raise exception 'Party not found in business'; end if;
  if _account_id is not null and not exists (
    select 1 from public.business_accounts where id = _account_id and business_id = _business_id and not is_archived
  ) then raise exception 'Account not found in business'; end if;
  if _paid_minor > 0 and _account_id is null then raise exception 'Payment account is required'; end if;
  if _sale_type is null or _sale_type not in ('invoice', 'quotation') then raise exception 'Invalid sale type'; end if;
  if _sale_type = 'quotation' and _paid_minor <> 0 then raise exception 'Quotation cannot record payment'; end if;

  select * into v_settings from public.business_settings where business_id = _business_id for update;
  v_inv_no := v_settings.invoice_prefix || v_settings.next_invoice_number::text;
  update public.business_settings set next_invoice_number = next_invoice_number + 1 where business_id = _business_id;

  insert into public.sales (
    business_id, party_id, invoice_number, sale_type, status,
    payment_method, account_id, issued_at, due_date, notes, created_by
  ) values (
    _business_id, _party_id, v_inv_no, _sale_type, 'draft',
    _payment_method, _account_id, _issued_at, _due_date, _notes, v_uid
  ) returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::numeric(14,3);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;

    v_unit_price := coalesce((v_item->>'unit_price_minor')::bigint, 0);
    v_item_disc := coalesce((v_item->>'discount_minor')::bigint, 0);
    v_tax_bps := coalesce((v_item->>'tax_rate_bps')::integer, 0);
    if v_qty is null or v_unit_price < 0 or v_item_disc < 0 or v_tax_bps not between 0 and 10000
       or v_item_disc > round(v_qty * v_unit_price) then raise exception 'Invalid invoice line'; end if;
    v_line_base := greatest(0, round(v_qty * v_unit_price)::bigint - v_item_disc);
    v_line_tax := round((v_line_base * v_tax_bps)::numeric / 10000.0)::bigint;
    v_line_total := v_line_base + v_line_tax;

    v_subtotal := v_subtotal + v_line_base;
    v_tax_total := v_tax_total + v_line_tax;

    if (v_item->>'product_id') is not null and (v_item->>'product_id') <> '' then
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and business_id = _business_id for update;
      if not found then raise exception 'Product not found in business'; end if;

      if _sale_type = 'invoice' and v_prod.track_inventory then
        if not v_settings.allow_negative_stock and v_prod.current_stock < v_qty then
          raise exception 'Insufficient stock for product %', v_prod.name;
        end if;
        update public.products set current_stock = current_stock - v_qty, updated_at = now() where id = v_prod.id;
        insert into public.stock_movements (business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
        values (_business_id, v_prod.id, 'sale_out', v_qty, v_prod.purchase_price_minor, 'sale', v_sale_id, 'Invoice ' || v_inv_no, v_uid);

        if (v_prod.current_stock - v_qty) <= v_prod.min_stock_threshold then
          insert into public.business_notifications (business_id, recipient_user_id, type, channel, delivery_status, title, body, entity_type, entity_id)
          values (_business_id, v_uid, 'low_stock', 'in_app', 'delivered', 'Low Stock: ' || v_prod.name, 'Remaining stock is ' || (v_prod.current_stock - v_qty)::text || ' ' || v_prod.unit, 'product', v_prod.id);
        end if;
      end if;

      insert into public.sales_items (sale_id, product_id, item_name, quantity, unit_price_minor, cost_price_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_sale_id, v_prod.id, coalesce(v_item->>'item_name', v_prod.name), v_qty, v_unit_price, v_prod.purchase_price_minor, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    else
      insert into public.sales_items (sale_id, item_name, quantity, unit_price_minor, cost_price_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_sale_id, v_item->>'item_name', v_qty, v_unit_price, 0, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    end if;
  end loop;

  v_total := greatest(0, v_subtotal - coalesce(_discount_minor, 0) + v_tax_total);
  if _discount_minor > v_subtotal then raise exception 'Discount exceeds subtotal'; end if;
  if _party_id is null and _paid_minor < v_total and _sale_type = 'invoice' then raise exception 'Party required for unpaid balance'; end if;
  if _paid_minor > v_total then raise exception 'Paid amount cannot exceed invoice total'; end if;
  v_due := v_total - _paid_minor;

  if _sale_type = 'quotation' then
    v_status := 'draft';
  elsif v_due = 0 then
    v_status := 'paid';
  elsif _paid_minor > 0 then
    v_status := 'partial';
  else
    v_status := 'unpaid';
  end if;

  update public.sales
  set subtotal_minor = v_subtotal,
      discount_minor = coalesce(_discount_minor, 0),
      tax_minor = v_tax_total,
      total_minor = v_total,
      paid_minor = _paid_minor,
      due_minor = v_due,
      status = v_status
  where id = v_sale_id;

  if _sale_type = 'invoice' then
    if _party_id is not null then
      select current_balance_minor into v_party_bal from public.parties where id = _party_id and business_id = _business_id for update;
      v_party_bal := v_party_bal + v_total;
      update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
      insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
      values (_business_id, _party_id, 'sale', v_sale_id, v_inv_no, v_total, 0, v_party_bal, _issued_at, 'Sale Invoice ' || v_inv_no, v_uid);

      if _paid_minor > 0 then
        v_party_bal := v_party_bal - _paid_minor;
        update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
        insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
        values (_business_id, _party_id, 'payment_in', v_sale_id, v_inv_no, 0, _paid_minor, v_party_bal, _issued_at, 'Payment for ' || v_inv_no, v_uid);
      end if;
    end if;

    if _paid_minor > 0 and _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor + _paid_minor, updated_at = now() where id = _account_id and business_id = _business_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'inflow', _paid_minor, 'sale', v_sale_id, 'Sale ' || v_inv_no, _issued_at, v_uid);
    end if;
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'sale.created', 'sale', v_sale_id, jsonb_build_object('invoice_number', v_inv_no, 'total_minor', v_total, 'paid_minor', _paid_minor));

  return v_sale_id;
end $$;

create or replace function public.record_business_purchase(
  _business_id uuid,
  _party_id uuid,
  _items jsonb,
  _discount_minor bigint default 0,
  _paid_minor bigint default 0,
  _payment_method text default 'cash',
  _account_id uuid default null,
  _billed_at timestamptz default now(),
  _due_date date default null,
  _notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.business_settings%rowtype;
  v_bill_no text;
  v_pur_id uuid;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty numeric(14,3);
  v_unit_cost bigint;
  v_item_disc bigint;
  v_tax_bps integer;
  v_line_base bigint;
  v_line_tax bigint;
  v_line_total bigint;
  v_subtotal bigint := 0;
  v_tax_total bigint := 0;
  v_total bigint := 0;
  v_due bigint := 0;
  v_status text;
  v_party_bal bigint;
begin
  if not public.has_business_permission(_business_id, 'purchases:write') then
    raise exception 'Forbidden: missing purchases:write permission';
  end if;
  if _discount_minor is null or _discount_minor < 0 or _paid_minor is null or _paid_minor < 0 then
    raise exception 'Discount and payment must be nonnegative';
  end if;
  if _items is null or jsonb_typeof(_items) <> 'array' then raise exception 'Items must be an array'; end if;
  if jsonb_array_length(_items) = 0 then raise exception 'At least one item is required'; end if;
  if _party_id is not null and not exists (
    select 1 from public.parties where id = _party_id and business_id = _business_id and not is_archived
  ) then raise exception 'Party not found in business'; end if;
  if _account_id is not null and not exists (
    select 1 from public.business_accounts where id = _account_id and business_id = _business_id and not is_archived
  ) then raise exception 'Account not found in business'; end if;
  if _paid_minor > 0 and _account_id is null then raise exception 'Payment account is required'; end if;

  select * into v_settings from public.business_settings where business_id = _business_id for update;
  v_bill_no := v_settings.purchase_prefix || v_settings.next_purchase_number::text;
  update public.business_settings set next_purchase_number = next_purchase_number + 1 where business_id = _business_id;

  insert into public.purchases (
    business_id, party_id, bill_number, status, payment_method, account_id, billed_at, due_date, notes, created_by
  ) values (
    _business_id, _party_id, v_bill_no, 'unpaid', _payment_method, _account_id, _billed_at, _due_date, _notes, v_uid
  ) returning id into v_pur_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::numeric(14,3);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;

    v_unit_cost := coalesce((v_item->>'unit_cost_minor')::bigint, 0);
    v_item_disc := coalesce((v_item->>'discount_minor')::bigint, 0);
    v_tax_bps := coalesce((v_item->>'tax_rate_bps')::integer, 0);
    if v_qty is null or v_unit_cost < 0 or v_item_disc < 0 or v_tax_bps not between 0 and 10000
       or v_item_disc > round(v_qty * v_unit_cost) then raise exception 'Invalid invoice line'; end if;
    v_line_base := greatest(0, round(v_qty * v_unit_cost)::bigint - v_item_disc);
    v_line_tax := round((v_line_base * v_tax_bps)::numeric / 10000.0)::bigint;
    v_line_total := v_line_base + v_line_tax;
    v_subtotal := v_subtotal + v_line_base;
    v_tax_total := v_tax_total + v_line_tax;

    if (v_item->>'product_id') is not null and (v_item->>'product_id') <> '' then
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and business_id = _business_id for update;
      if not found then raise exception 'Product not found in business'; end if;

      update public.products
      set current_stock = current_stock + v_qty,
          purchase_price_minor = v_unit_cost,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_movements (business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
      values (_business_id, v_prod.id, 'purchase_in', v_qty, v_unit_cost, 'purchase', v_pur_id, 'Bill ' || v_bill_no, v_uid);

      insert into public.purchase_items (purchase_id, product_id, item_name, quantity, unit_cost_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_pur_id, v_prod.id, coalesce(v_item->>'item_name', v_prod.name), v_qty, v_unit_cost, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    else
      insert into public.purchase_items (purchase_id, item_name, quantity, unit_cost_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_pur_id, v_item->>'item_name', v_qty, v_unit_cost, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    end if;
  end loop;

  v_total := greatest(0, v_subtotal - coalesce(_discount_minor, 0) + v_tax_total);
  if _discount_minor > v_subtotal then raise exception 'Discount exceeds subtotal'; end if;
  if _party_id is null and _paid_minor < v_total then raise exception 'Party required for unpaid balance'; end if;
  if _paid_minor > v_total then raise exception 'Paid amount cannot exceed purchase total'; end if;
  v_due := v_total - _paid_minor;
  v_status := case when v_due = 0 then 'paid' when _paid_minor > 0 then 'partial' else 'unpaid' end;

  update public.purchases
  set subtotal_minor = v_subtotal,
      discount_minor = coalesce(_discount_minor, 0),
      tax_minor = v_tax_total,
      total_minor = v_total,
      paid_minor = _paid_minor,
      due_minor = v_due,
      status = v_status
  where id = v_pur_id;

  if _party_id is not null then
    select current_balance_minor into v_party_bal from public.parties where id = _party_id and business_id = _business_id for update;
    v_party_bal := v_party_bal - v_total;
    update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'purchase', v_pur_id, v_bill_no, 0, v_total, v_party_bal, _billed_at, 'Purchase Bill ' || v_bill_no, v_uid);

    if _paid_minor > 0 then
      v_party_bal := v_party_bal + _paid_minor;
      update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
      insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
      values (_business_id, _party_id, 'payment_out', v_pur_id, v_bill_no, _paid_minor, 0, v_party_bal, _billed_at, 'Payment for ' || v_bill_no, v_uid);
    end if;
  end if;

  if _paid_minor > 0 and _account_id is not null then
    update public.business_accounts set current_balance_minor = current_balance_minor - _paid_minor, updated_at = now() where id = _account_id and business_id = _business_id;
    insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
    values (_business_id, _account_id, 'outflow', _paid_minor, 'purchase', v_pur_id, 'Purchase ' || v_bill_no, _billed_at, v_uid);
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'purchase.created', 'purchase', v_pur_id, jsonb_build_object('bill_number', v_bill_no, 'total_minor', v_total));

  return v_pur_id;
end $$;

create or replace function public.record_party_payment(
  _business_id uuid,
  _party_id uuid,
  _direction text,
  _amount_minor bigint,
  _account_id uuid default null,
  _sale_id uuid default null,
  _purchase_id uuid default null,
  _payment_method text default 'cash',
  _reference_number text default null,
  _note text default null,
  _paid_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pay_id uuid;
  v_bal bigint;
  v_sale public.sales%rowtype;
  v_pur public.purchases%rowtype;
begin
  if not public.has_business_permission(_business_id, 'parties:write') then
    raise exception 'Forbidden: missing parties:write permission';
  end if;
  if _amount_minor <= 0 then raise exception 'Amount must be positive'; end if;
  if _amount_minor is null or _direction is null or _direction not in ('in','out') then raise exception 'Invalid payment'; end if;
  if not exists (select 1 from public.parties where id = _party_id and business_id = _business_id and not is_archived) then raise exception 'Party not found in business'; end if;
  if _account_id is null or not exists (select 1 from public.business_accounts where id = _account_id and business_id = _business_id and not is_archived) then raise exception 'Payment account not found in business'; end if;
  if (_sale_id is not null and _direction <> 'in') or (_purchase_id is not null and _direction <> 'out') then raise exception 'Invalid payment reference direction'; end if;
  if _sale_id is not null then
    select * into v_sale from public.sales where id = _sale_id and business_id = _business_id and party_id = _party_id for update;
    if not found or v_sale.status not in ('unpaid','partial') or v_sale.due_minor < _amount_minor then raise exception 'Invalid sale or payment exceeds due'; end if;
  end if;
  if _purchase_id is not null then
    select * into v_pur from public.purchases where id = _purchase_id and business_id = _business_id and party_id = _party_id for update;
    if not found or v_pur.status not in ('unpaid','partial') or v_pur.due_minor < _amount_minor then raise exception 'Invalid purchase or payment exceeds due'; end if;
  end if;

  insert into public.payments (business_id, party_id, account_id, direction, sale_id, purchase_id, amount_minor, payment_method, reference_number, paid_at, note, created_by)
  values (_business_id, _party_id, _account_id, _direction, _sale_id, _purchase_id, _amount_minor, _payment_method, _reference_number, _paid_at, _note, v_uid)
  returning id into v_pay_id;

  select current_balance_minor into v_bal from public.parties where id = _party_id and business_id = _business_id for update;
  if _direction = 'in' then
    v_bal := v_bal - _amount_minor;
    update public.parties set current_balance_minor = v_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'payment_in', v_pay_id, _reference_number, 0, _amount_minor, v_bal, _paid_at, coalesce(_note, 'Payment received'), v_uid);
    if _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor + _amount_minor, updated_at = now() where id = _account_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'inflow', _amount_minor, 'payment', v_pay_id, coalesce(_note, 'Customer payment'), _paid_at, v_uid);
    end if;
    if _sale_id is not null then
      select * into v_sale from public.sales where id = _sale_id for update;
      update public.sales
      set paid_minor = least(total_minor, paid_minor + _amount_minor),
          due_minor = greatest(0, due_minor - _amount_minor),
          status = case when due_minor - _amount_minor <= 0 then 'paid' else 'partial' end,
          updated_at = now()
      where id = _sale_id;
    end if;
  else
    v_bal := v_bal + _amount_minor;
    update public.parties set current_balance_minor = v_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'payment_out', v_pay_id, _reference_number, _amount_minor, 0, v_bal, _paid_at, coalesce(_note, 'Payment paid'), v_uid);
    if _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor - _amount_minor, updated_at = now() where id = _account_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'outflow', _amount_minor, 'payment', v_pay_id, coalesce(_note, 'Supplier payment'), _paid_at, v_uid);
    end if;
    if _purchase_id is not null then
      select * into v_pur from public.purchases where id = _purchase_id for update;
      update public.purchases
      set paid_minor = least(total_minor, paid_minor + _amount_minor),
          due_minor = greatest(0, due_minor - _amount_minor),
          status = case when due_minor - _amount_minor <= 0 then 'paid' else 'partial' end,
          updated_at = now()
      where id = _purchase_id;
    end if;
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'payment.recorded', 'payment', v_pay_id, jsonb_build_object('direction', _direction, 'amount_minor', _amount_minor));

  return v_pay_id;
end $$;

create or replace function public.record_account_transfer(
  _business_id uuid,
  _from_account_id uuid,
  _to_account_id uuid,
  _amount_minor bigint,
  _note text default null,
  _occurred_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tx_id uuid;
begin
  if not public.has_business_permission(_business_id, 'accounts:write') then
    raise exception 'Forbidden: missing accounts:write permission';
  end if;
  if _from_account_id = _to_account_id then raise exception 'Source and destination accounts must differ'; end if;
  if _amount_minor <= 0 then raise exception 'Transfer amount must be positive'; end if;
  if _amount_minor is null or _from_account_id is null or _to_account_id is null then raise exception 'Missing transfer inputs'; end if;
  perform id from public.business_accounts where business_id = _business_id and not is_archived and id in (_from_account_id, _to_account_id) order by id for update;
  if (select count(*) from public.business_accounts where business_id = _business_id and not is_archived and id in (_from_account_id, _to_account_id)) <> 2 then raise exception 'Transfer accounts not found in business'; end if;

  update public.business_accounts set current_balance_minor = current_balance_minor - _amount_minor, updated_at = now()
  where id = _from_account_id and business_id = _business_id;
  update public.business_accounts set current_balance_minor = current_balance_minor + _amount_minor, updated_at = now()
  where id = _to_account_id and business_id = _business_id;

  insert into public.account_transactions (business_id, account_id, to_account_id, tx_type, amount_minor, reference_type, note, occurred_at, created_by)
  values (_business_id, _from_account_id, _to_account_id, 'transfer_out', _amount_minor, 'transfer', coalesce(_note, 'Account transfer'), _occurred_at, v_uid)
  returning id into v_tx_id;

  insert into public.account_transactions (business_id, account_id, to_account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
  values (_business_id, _to_account_id, _from_account_id, 'transfer_in', _amount_minor, 'transfer', v_tx_id, coalesce(_note, 'Account transfer'), _occurred_at, v_uid);

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'account.transfer', 'account_transaction', v_tx_id, jsonb_build_object('amount_minor', _amount_minor));

  return v_tx_id;
end $$;

create or replace function public.has_business_permission(_business_id uuid, _perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = _business_id and b.owner_id = auth.uid()
  ) or exists (
    select 1
    from public.business_members bm
    join public.roles r on r.id = bm.role_id and (r.business_id is null or r.business_id = bm.business_id)
    join public.role_permissions rp on rp.role_id = r.id
    where bm.business_id = _business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
      and rp.permission_code = _perm
  );
$$;

-- Preserve the account balance and its movement as a single atomic operation.
create or replace function public.record_business_manual_tx(
  _business_id uuid, _account_id uuid, _tx_type text, _amount_minor bigint,
  _note text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_business_permission(_business_id, 'accounts:write') then
    raise exception 'Forbidden: missing accounts:write permission';
  end if;
  if _amount_minor is null or _amount_minor <= 0 or _tx_type is null or _tx_type not in ('inflow','outflow') then
    raise exception 'Invalid account transaction';
  end if;
  update public.business_accounts
    set current_balance_minor = current_balance_minor + case when _tx_type = 'inflow' then _amount_minor else -_amount_minor end,
        updated_at = now()
    where id = _account_id and business_id = _business_id and not is_archived;
  if not found then raise exception 'Account not found in business'; end if;
  insert into public.account_transactions(business_id, account_id, tx_type, amount_minor, reference_type, note, created_by)
    values (_business_id, _account_id, _tx_type, _amount_minor, 'manual', _note, auth.uid())
    returning id into v_id;
  return v_id;
end $$;
