-- Public bucket for dish photos. Files live under "<restaurant_id>/..." so policies can check ownership.
insert into storage.buckets (id, name, public) values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "menu images are public" on storage.objects for select
  using (bucket_id = 'menu-images');

create policy "managers upload menu images" on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));

create policy "managers update menu images" on storage.objects for update to authenticated
  using (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));

create policy "managers delete menu images" on storage.objects for delete to authenticated
  using (bucket_id = 'menu-images'
    and private.has_role(((storage.foldername(name))[1])::uuid, array['admin','manager']::public.app_role[]));
