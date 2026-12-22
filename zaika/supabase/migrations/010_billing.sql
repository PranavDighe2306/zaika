-- Phase 8: billing and payments.
-- Bills and payments have no INSERT/UPDATE rights for browsers (002). Everything below is a database function that
-- checks the caller's role itself. Online (card/UPI) payments can only be completed by the backend, which holds the
-- service-role key, after it has verified the payment with the gateway.

-- A bill can only ever be paid once.
create unique index payments_one_success_per_bill on public.payments (bill_id) where status = 'succeeded';

-- Closed bills and payment amounts never change.
create function private.guard_bill_closed() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status in ('paid', 'void')
     and (new.status, new.subtotal, new.cgst, new.sgst, new.discount, new.total_amount, new.paid_at)
         is distinct from (old.status, old.subtotal, old.cgst, old.sgst, old.discount, old.total_amount, old.paid_at) then
    raise exception 'A closed bill cannot be changed';
  end if;
  return new;
end $$;
create trigger guard_closed before update on public.bills for each row execute function private.guard_bill_closed();

create function private.guard_payment_update() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.bill_id, new.amount, new.method) is distinct from (old.bill_id, old.amount, old.method) and old.status = 'succeeded' then
    raise exception 'A completed payment cannot be changed';
  end if;
  if old.status = 'succeeded' and new.status <> 'succeeded' and new.status <> 'refunded' then
    raise exception 'A completed payment cannot be reversed here';
  end if;
  return new;
end $$;
create trigger guard_update before update on public.payments for each row execute function private.guard_payment_update();

-- A card/UPI attempt that has been "pending" this long is treated as abandoned.
create function private.payment_is_fresh(p_created timestamptz) returns boolean
language sql stable set search_path = '' as $$ select p_created > now() - interval '15 minutes' $$;

create function private.bill_amounts(p_restaurant uuid, p_subtotal numeric, p_discount numeric)
returns table (cgst numeric, sgst numeric, total numeric)
language sql stable set search_path = '' as $$
  select round((p_subtotal - p_discount) * r.cgst_rate, 2), round((p_subtotal - p_discount) * r.sgst_rate, 2),
         (p_subtotal - p_discount) + round((p_subtotal - p_discount) * r.cgst_rate, 2) + round((p_subtotal - p_discount) * r.sgst_rate, 2)
  from public.restaurants r where r.id = p_restaurant;
$$;

-- ───────────── staff: generate / refresh / void ─────────────
-- Bills the table's current session: every non-cancelled order not yet on a bill. Calling it again refreshes
-- the open bill with orders placed since. p_discount null keeps the current discount; a discount needs manager/admin.
create function public.generate_bill(p_table_id uuid, p_discount numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_table    public.restaurant_tables;
  v_bill     public.bills;
  v_subtotal numeric;
  v_orders   int;
  v_discount numeric;
  v_amounts  record;
begin
  select * into v_table from public.restaurant_tables where id = p_table_id for update;
  if not found or not private.has_role(v_table.restaurant_id, array['admin','manager','waiter']::public.app_role[]) then
    raise exception 'Table not found or you do not have access';
  end if;
  if v_table.session_started_at is null then raise exception 'This table has no active guest session'; end if;

  select * into v_bill from public.bills where table_id = p_table_id and status = 'open' for update;
  if found and exists (select 1 from public.payments where bill_id = v_bill.id
                         and (status = 'succeeded' or (status = 'pending' and private.payment_is_fresh(created_at)))) then
    raise exception 'A payment is in progress for this bill. Wait for it to finish or let it expire.';
  end if;

  v_discount := coalesce(p_discount, v_bill.discount, 0);
  if p_discount is not null and p_discount <> coalesce(v_bill.discount, 0) then
    if p_discount < 0 then raise exception 'Discount cannot be negative'; end if;
    if not private.has_role(v_table.restaurant_id, array['admin','manager']::public.app_role[]) then
      raise exception 'Only a manager or admin can apply a discount';
    end if;
  end if;

  select coalesce(sum(subtotal), 0), count(*) into v_subtotal, v_orders from public.orders
   where table_id = p_table_id and status <> 'cancelled'
     and ((bill_id is null and created_at >= v_table.session_started_at) or bill_id = v_bill.id);
  if v_orders = 0 then raise exception 'There are no orders to bill for this table'; end if;
  if v_discount > v_subtotal then raise exception 'Discount cannot be more than the bill subtotal'; end if;

  select * into v_amounts from private.bill_amounts(v_table.restaurant_id, v_subtotal, v_discount);
  if v_bill.id is null then
    insert into public.bills (restaurant_id, table_id, table_number, subtotal, cgst, sgst, discount, total_amount)
    values (v_table.restaurant_id, p_table_id, v_table.number, v_subtotal, v_amounts.cgst, v_amounts.sgst, v_discount, v_amounts.total)
    returning * into v_bill;
  else
    update public.bills set subtotal = v_subtotal, cgst = v_amounts.cgst, sgst = v_amounts.sgst, discount = v_discount,
           total_amount = v_amounts.total, updated_at = now() where id = v_bill.id returning * into v_bill;
    update public.payments set status = 'failed', updated_at = now() where bill_id = v_bill.id and status = 'pending';
  end if;

  update public.orders set bill_id = v_bill.id
   where table_id = p_table_id and status <> 'cancelled' and bill_id is null and created_at >= v_table.session_started_at;
  return v_bill.id;
end $$;

create function public.void_bill(p_bill_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or not private.has_role(v_bill.restaurant_id, array['admin','manager']::public.app_role[]) then
    raise exception 'Bill not found or you do not have access';
  end if;
  if v_bill.status <> 'open' then raise exception 'Only an open bill can be voided'; end if;
  if exists (select 1 from public.payments where bill_id = p_bill_id
               and (status = 'succeeded' or (status = 'pending' and private.payment_is_fresh(created_at)))) then
    raise exception 'A payment is in progress for this bill';
  end if;
  update public.payments set status = 'failed', updated_at = now() where bill_id = p_bill_id and status = 'pending';
  update public.orders set bill_id = null where bill_id = p_bill_id;
  update public.bills set status = 'void', updated_at = now() where id = p_bill_id;
end $$;

-- ───────────── settling (internal) ─────────────
create function private.settle_bill(p_bill_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
begin
  update public.bills set status = 'paid', paid_at = now(), updated_at = now()
   where id = p_bill_id and status = 'open' returning * into v_bill;
  if not found then raise exception 'This bill is not open'; end if;

  update public.orders set status = 'completed' where bill_id = p_bill_id and status = 'served';
  update public.waiter_requests set status = 'resolved'
   where table_id = v_bill.table_id and type = 'bill' and status in ('open', 'acknowledged');
  update public.restaurant_tables set status = 'cleaning', session_started_at = null where id = v_bill.table_id;
end $$;

-- ───────────── cash (staff) ─────────────
create function public.record_cash_payment(p_bill_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay  uuid;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or not private.has_role(v_bill.restaurant_id, array['admin','manager','waiter']::public.app_role[]) then
    raise exception 'Bill not found or you do not have access';
  end if;
  if v_bill.status <> 'open' then raise exception 'This bill is not open'; end if;
  if exists (select 1 from public.payments where bill_id = p_bill_id and status = 'pending' and private.payment_is_fresh(created_at)) then
    raise exception 'An online payment is in progress for this bill';
  end if;
  update public.payments set status = 'failed', updated_at = now() where bill_id = p_bill_id and status = 'pending';

  insert into public.payments (restaurant_id, bill_id, method, amount, status, provider, verified_at, recorded_by)
  values (v_bill.restaurant_id, p_bill_id, 'cash', v_bill.total_amount, 'succeeded', 'cash', now(), (select auth.uid()))
  returning id into v_pay;
  perform private.settle_bill(p_bill_id);
  return v_pay;
end $$;

-- ───────────── online payments (backend only) ─────────────
create function public.get_payable_bill(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('bill_id', b.id, 'bill_number', b.bill_number, 'restaurant_id', b.restaurant_id,
           'total_amount', b.total_amount,
           'pending_provider_order_id', (select p.provider_order_id from public.payments p
              where p.bill_id = b.id and p.status = 'pending' and p.amount = b.total_amount and private.payment_is_fresh(p.created_at)
              order by p.created_at desc limit 1))
  from public.bills b join public.restaurant_tables t on t.id = b.table_id
  where t.qr_token = p_token and b.status = 'open';
$$;

create function public.record_pending_payment(p_bill_id uuid, p_method public.payment_method, p_provider text, p_provider_order_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_bill public.bills;
  v_pay  uuid;
begin
  if p_method = 'cash' then raise exception 'Cash is recorded by staff'; end if;
  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found or v_bill.status <> 'open' then raise exception 'This bill is not open'; end if;
  insert into public.payments (restaurant_id, bill_id, method, amount, status, provider, provider_order_id)
  values (v_bill.restaurant_id, p_bill_id, p_method, v_bill.total_amount, 'pending', p_provider, p_provider_order_id)
  returning id into v_pay;
  return v_pay;
end $$;

-- Called only after the backend has verified the signature AND fetched the payment from the gateway.
-- Idempotent: the same payment confirmed twice (checkout return + webhook) is accepted once.
create function public.finalize_online_payment(p_provider_order_id text, p_provider_payment_id text, p_amount numeric, p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_pay  public.payments;
  v_bill public.bills;
begin
  if p_method = 'cash' then raise exception 'Invalid payment method'; end if;
  select * into v_pay from public.payments where provider_order_id = p_provider_order_id for update;
  if not found then raise exception 'Unknown payment'; end if;

  if v_pay.status = 'succeeded' then
    if v_pay.provider_payment_id = p_provider_payment_id then
      return jsonb_build_object('bill_id', v_pay.bill_id, 'status', 'paid', 'already', true);
    end if;
    raise exception 'This payment was already completed with a different transaction';
  end if;
  if v_pay.status not in ('pending', 'failed') then raise exception 'This payment can no longer be completed'; end if;
  if p_amount <> v_pay.amount then raise exception 'Paid amount does not match the bill'; end if;

  select * into v_bill from public.bills where id = v_pay.bill_id for update;
  if v_bill.status <> 'open' then raise exception 'The bill is no longer open (refund may be needed)'; end if;
  if v_bill.total_amount <> v_pay.amount then raise exception 'The bill changed after this payment started (refund may be needed)'; end if;

  update public.payments set status = 'succeeded', method = p_method, provider_payment_id = p_provider_payment_id,
         verified_at = now(), updated_at = now() where id = v_pay.id;
  perform private.settle_bill(v_bill.id);
  return jsonb_build_object('bill_id', v_bill.id, 'status', 'paid');
end $$;

create function public.mark_payment_failed(p_provider_order_id text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set status = 'failed', updated_at = now() where provider_order_id = p_provider_order_id and status = 'pending';
$$;

-- ───────────── guest view of the bill ─────────────
create function public.get_session_bill(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_table public.restaurant_tables;
  v_rest  public.restaurants;
  v_bill  public.bills;
  v_state text;
  v_lines jsonb;
  v_preview jsonb;
  v_sub   numeric;
  v_amounts record;
begin
  select * into v_table from public.restaurant_tables where qr_token = p_token;
  if not found then return null; end if;
  select * into v_rest from public.restaurants where id = v_table.restaurant_id;

  select * into v_bill from public.bills where table_id = v_table.id and status = 'open';
  if found then v_state := 'open';
  else
    select * into v_bill from public.bills where table_id = v_table.id and status = 'paid' and paid_at > now() - interval '15 minutes'
     order by paid_at desc limit 1;
    v_state := case when found then 'paid' else 'none' end;
  end if;

  if v_state <> 'none' then
    select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) into v_lines from (
      select jsonb_build_object('name', oi.item_name, 'quantity', sum(oi.quantity), 'unit_price', oi.unit_price, 'line_total', sum(oi.line_total)) x
      from public.orders o join public.order_items oi on oi.order_id = o.id
      where o.bill_id = v_bill.id group by oi.item_name, oi.unit_price) s;
    return jsonb_build_object('state', v_state, 'lines', v_lines,
      'bill', jsonb_build_object('id', v_bill.id, 'bill_number', v_bill.bill_number, 'subtotal', v_bill.subtotal, 'cgst', v_bill.cgst,
         'sgst', v_bill.sgst, 'discount', v_bill.discount, 'total_amount', v_bill.total_amount, 'paid_at', v_bill.paid_at, 'created_at', v_bill.created_at,
         'method', (select p.method from public.payments p where p.bill_id = v_bill.id and p.status = 'succeeded' limit 1)),
      'payment_pending', exists (select 1 from public.payments p where p.bill_id = v_bill.id and p.status = 'pending' and private.payment_is_fresh(p.created_at)),
      'restaurant', jsonb_build_object('name', v_rest.name, 'city', v_rest.city),
      'table_number', v_table.number);
  end if;

  -- No bill yet: show the running tab so the guest knows what to expect.
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) into v_lines from (
    select jsonb_build_object('name', oi.item_name, 'quantity', sum(oi.quantity), 'unit_price', oi.unit_price, 'line_total', sum(oi.line_total)) x
    from public.orders o join public.order_items oi on oi.order_id = o.id
    where o.table_id = v_table.id and o.bill_id is null and o.status <> 'cancelled'
      and v_table.session_started_at is not null and o.created_at >= v_table.session_started_at
    group by oi.item_name, oi.unit_price) s;
  select coalesce(sum((e->>'line_total')::numeric), 0) into v_sub from jsonb_array_elements(v_lines) e;
  select * into v_amounts from private.bill_amounts(v_table.restaurant_id, v_sub, 0);
  return jsonb_build_object('state', 'none', 'lines', v_lines,
    'preview', jsonb_build_object('subtotal', v_sub, 'cgst', v_amounts.cgst, 'sgst', v_amounts.sgst, 'total_amount', v_amounts.total),
    'restaurant', jsonb_build_object('name', v_rest.name, 'city', v_rest.city), 'table_number', v_table.number);
end $$;

-- ───────────── tell the guest's screen when the bill changes ─────────────
create function private.broadcast_bill_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_table uuid;
begin
  -- Separate statements on purpose: PL/pgSQL rejects a reference to a column the firing table doesn't have.
  if tg_table_name = 'bills' then
    v_table := new.table_id;
  else
    select b.table_id into v_table from public.bills b where b.id = new.bill_id;
  end if;
  if v_table is null then return new; end if;
  select qr_token into v_token from public.restaurant_tables where id = v_table;
  if v_token is null then return new; end if;
  begin
    perform realtime.send(jsonb_build_object('status', new.status, 'at', now()), 'bill_changed', private.table_channel(v_token), false);
  exception when others then
    raise warning 'bill broadcast failed: %', sqlerrm;
  end;
  return new;
end $$;
create trigger broadcast_insert after insert on public.bills for each row execute function private.broadcast_bill_change();
create trigger broadcast_status after update of status, total_amount on public.bills
  for each row when (old.status is distinct from new.status or old.total_amount is distinct from new.total_amount)
  execute function private.broadcast_bill_change();
create trigger broadcast_status after insert or update of status on public.payments
  for each row execute function private.broadcast_bill_change();

-- ───────────── who may call what ─────────────
revoke execute on function public.generate_bill(uuid, numeric), public.void_bill(uuid), public.record_cash_payment(uuid),
  public.get_payable_bill(text), public.record_pending_payment(uuid, public.payment_method, text, text),
  public.finalize_online_payment(text, text, numeric, public.payment_method), public.mark_payment_failed(text),
  public.get_session_bill(text) from public;
revoke execute on function private.guard_bill_closed(), private.guard_payment_update(), private.payment_is_fresh(timestamptz),
  private.bill_amounts(uuid, numeric, numeric), private.settle_bill(uuid), private.broadcast_bill_change() from public;
grant execute on function public.generate_bill(uuid, numeric), public.void_bill(uuid), public.record_cash_payment(uuid) to authenticated;
grant execute on function public.get_session_bill(text) to anon, authenticated;
grant execute on function public.get_payable_bill(text), public.record_pending_payment(uuid, public.payment_method, text, text),
  public.finalize_online_payment(text, text, numeric, public.payment_method), public.mark_payment_failed(text) to service_role;
