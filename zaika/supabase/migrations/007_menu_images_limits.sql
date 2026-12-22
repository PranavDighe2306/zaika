-- Phase 5B: enforce image rules on the server too, not only in the browser form.
update storage.buckets
   set file_size_limit = 2097152,                                   -- 2 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'menu-images';
