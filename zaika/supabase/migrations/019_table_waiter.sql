-- A table can have one assigned waiter; a waiter can have at most 5 tables.
alter table public.restaurant_tables
  add column assigned_staff_id uuid references public.staff (id) on delete set null;
create index restaurant_tables_assigned_idx on public.restaurant_tables (assigned_staff_id);

create function private.check_table_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_staff_id is null then return new; end if;
  perform 1 from public.staff s where s.id = new.assigned_staff_id and s.restaurant_id = new.restaurant_id for update;
  if not found then raise exception 'That staff member is not part of this restaurant'; end if;
  if (select count(*) from public.restaurant_tables t where t.assigned_staff_id = new.assigned_staff_id and t.id <> new.id) >= 5 then
    raise exception 'A waiter can have at most 5 tables';
  end if;
  return new;
end $$;
create trigger restaurant_tables_assignment before insert or update of assigned_staff_id on public.restaurant_tables
  for each row execute function private.check_table_assignment();

create or replace function private.guard_table_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin','manager']::public.app_role[])
     and (new.restaurant_id, new.number, new.capacity, new.area, new.pos_x, new.pos_y, new.qr_token, new.assigned_staff_id)
         is distinct from (old.restaurant_id, old.number, old.capacity, old.area, old.pos_x, old.pos_y, old.qr_token, old.assigned_staff_id)
     -- removing a staff member clears their tables
     and not (new.assigned_staff_id is null and not exists (select 1 from public.staff s where s.id = old.assigned_staff_id)) then
    raise exception 'Only managers and admins can edit table details';
  end if;
  return new;
end $$;
