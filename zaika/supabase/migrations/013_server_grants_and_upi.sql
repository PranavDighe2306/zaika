-- The API server reads and adds staff; newer Supabase projects do not grant this automatically.
grant select, insert on public.staff to service_role;

-- Staff confirm a UPI payment made to the restaurant's own QR scanner.
create function public.record_upi_payment(p_bill_id uuid) returns uuid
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
  values (v_bill.restaurant_id, p_bill_id, 'upi', v_bill.total_amount, 'succeeded', 'manual_upi', now(), (select auth.uid()))
  returning id into v_pay;
  perform private.settle_bill(p_bill_id);
  return v_pay;
end $$;

revoke execute on function public.record_upi_payment(uuid) from public, anon;
grant execute on function public.record_upi_payment(uuid) to authenticated;
