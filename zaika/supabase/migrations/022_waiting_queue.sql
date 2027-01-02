-- Walk-in waiting queue, at most 10 waiting groups per section. Guests act only through the functions.
create table public.queue (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  section       text not null check (section in ('Family', 'Couple', 'General')),
  number        integer not null,
  name          text not null check (char_length(name) between 1 and 60),
  guests        smallint not null check (guests between 1 and 20),
  status        text not null default 'waiting' check (status in ('waiting', 'seated', 'left')),
  created_at    timestamptz not null default now()
);
alter table public.queue enable row level security;
revoke all on public.queue from public, anon, authenticated;
grant select, update on public.queue to authenticated;
create policy queue_read on public.queue for select to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));
create policy queue_change on public.queue for update to authenticated
  using (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]))
  with check (private.has_role(restaurant_id, array['admin','manager','waiter']::public.app_role[]));

create function public.join_queue(p_section text, p_name text, p_guests integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_rid uuid; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('queue' || p_section));
  select id into v_rid from public.restaurants order by created_at limit 1;
  if (select count(*) from public.queue where section = p_section and status = 'waiting' and created_at > now() - interval '3 hours') >= 10 then
    raise exception 'This queue is full. Please ask at the counter.';
  end if;
  insert into public.queue (restaurant_id, section, number, name, guests)
  values (v_rid, p_section, 1 + coalesce((select max(number) from public.queue where section = p_section
            and (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date), 0), btrim(p_name), p_guests)
  returning id into v_id;
  return v_id;
end $$;

create function public.queue_status(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('number', q.number, 'section', q.section,
    'status', case when q.status = 'waiting' and q.created_at <= now() - interval '3 hours' then 'left' else q.status end,
    'ahead', (select count(*) from public.queue a where a.section = q.section and a.status = 'waiting'
               and a.created_at < q.created_at and a.created_at > now() - interval '3 hours'))
  from public.queue q where q.id = p_id;
$$;

create function public.leave_queue(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.queue set status = 'left' where id = p_id and status = 'waiting';
$$;
revoke execute on function public.join_queue(text, text, integer), public.queue_status(uuid), public.leave_queue(uuid) from public;
grant execute on function public.join_queue(text, text, integer), public.queue_status(uuid), public.leave_queue(uuid) to anon, authenticated;
