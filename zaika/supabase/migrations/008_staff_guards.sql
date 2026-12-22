-- Phase 6: rules for what floor staff may do to requests and cancellations.
-- auth.uid() is null for the SQL editor, the service role and the guest RPCs, so those bypass these checks.

-- Waiter requests: staff may only move a request forward (open -> acknowledged -> resolved).
-- Who resolved it and when is stamped by the database, never taken from the browser.
create function private.guard_request_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    if (new.restaurant_id, new.table_number, new.type, new.note, new.created_at)
       is distinct from (old.restaurant_id, old.table_number, old.type, old.note, old.created_at) then
      raise exception 'Requests cannot be edited';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'open'         and new.status in ('acknowledged', 'resolved')) or
         (old.status = 'acknowledged' and new.status = 'resolved')) then
      raise exception 'Invalid request status change: % to %', old.status, new.status;
    end if;
  end if;

  if new.status is distinct from old.status and new.status = 'resolved' then
    new.resolved_at := now();
    new.resolved_by := (select auth.uid());
  else
    new.resolved_at := old.resolved_at;
    new.resolved_by := old.resolved_by;
  end if;
  return new;
end $$;
create trigger guard_update before update on public.waiter_requests
  for each row execute function private.guard_request_update();

-- Waiters can cancel an order that has not started cooking. Once it is being prepared,
-- food has been made, so only a manager or admin can cancel it.
create function private.guard_order_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status = 'preparing'
     and (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin', 'manager']::public.app_role[]) then
    raise exception 'Only a manager or admin can cancel an order that is already being prepared';
  end if;
  return new;
end $$;
create trigger guard_cancel before update of status on public.orders
  for each row execute function private.guard_order_cancel();

revoke execute on function private.guard_request_update(), private.guard_order_cancel() from public;
