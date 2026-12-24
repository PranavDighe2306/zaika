-- Marathi dish names and a "today's special" flag.
alter table public.menu_items
  add column name_mr text check (char_length(name_mr) <= 100),
  add column is_special boolean not null default false;
