-- One "Staff" role: waiter and kitchen accounts get the same access. Manager and admin are unchanged.
create or replace function private.has_role(rid uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active
      and (s.role = any (roles)
        or (s.role in ('waiter', 'kitchen') and roles && array['waiter', 'kitchen']::public.app_role[])));
$$;

create or replace function private.kitchen_sees(rid uuid, item_station public.kitchen_station) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.is_active
      and s.role in ('waiter', 'kitchen') and (s.station is null or s.station = item_station));
$$;
