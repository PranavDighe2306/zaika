-- Floors and areas ("Ground floor", "Terrace"). Table numbers stay unique across the whole restaurant.
alter table public.restaurant_tables
  add column area text not null default 'Ground floor' check (char_length(btrim(area)) between 1 and 30);

create or replace function private.guard_table_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
     and not private.has_role(old.restaurant_id, array['admin','manager']::public.app_role[])
     and (new.restaurant_id, new.number, new.capacity, new.area, new.pos_x, new.pos_y, new.qr_token)
         is distinct from (old.restaurant_id, old.number, old.capacity, old.area, old.pos_x, old.pos_y, old.qr_token) then
    raise exception 'Only managers and admins can edit table details';
  end if;
  return new;
end $$;
