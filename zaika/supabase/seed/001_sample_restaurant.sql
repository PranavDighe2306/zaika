-- Sample restaurant, menu and tables. Safe to run once on a fresh project.
insert into public.restaurants (id, name, slug, city)
values ('00000000-0000-0000-0000-0000000000a1', 'Zaika Kitchen', 'zaika-kitchen', 'Chhatrapati Sambhajinagar');

insert into public.menu_categories (restaurant_id, name, sort_order)
select '00000000-0000-0000-0000-0000000000a1', name, ord from (values
    ('Starters', 0),
    ('Main Course', 1),
    ('Breads', 2),
    ('Rice', 3),
    ('Drinks', 4),
    ('Desserts', 5)
) v(name, ord);

insert into public.menu_items (restaurant_id, category_id, name, description, price, is_veg, is_available, station, sort_order)
select '00000000-0000-0000-0000-0000000000a1', c.id, v.name, v.description, v.price, v.is_veg, v.is_available, v.station::public.kitchen_station, v.ord
from (values
    ('Starters', 'Paneer Tikka', 'Cottage cheese marinated in yogurt and spices, charred in the tandoor.', 280, true, true, 'tandoor', 0),
    ('Starters', 'Hara Bhara Kebab', 'Spinach, peas and potato patties, pan-seared with mint chutney.', 220, true, true, 'tandoor', 1),
    ('Starters', 'Chicken Tikka', 'Boneless chicken in a smoky red marinade, served with onion rings.', 320, false, true, 'tandoor', 2),
    ('Starters', 'Amritsari Fish Fry', 'Ajwain-spiced batter-fried fish with lemon and chaat masala.', 360, false, false, 'curry', 3),
    ('Main Course', 'Paneer Makhani', 'Paneer cubes in a silky tomato, butter and cream gravy.', 320, true, true, 'curry', 4),
    ('Main Course', 'Dal Makhani', 'Black lentils simmered overnight, finished with butter and cream.', 280, true, true, 'curry', 5),
    ('Main Course', 'Butter Chicken', 'Tandoori chicken in a mild, buttery tomato gravy.', 380, false, true, 'curry', 6),
    ('Main Course', 'Mutton Rogan Josh', 'Slow-cooked Kashmiri-style mutton with whole spices.', 460, false, true, 'curry', 7),
    ('Main Course', 'Kadai Paneer', 'Paneer with peppers and onions in a freshly ground masala.', 310, true, true, 'curry', 8),
    ('Main Course', 'Veg Kolhapuri', 'Mixed vegetables in a fiery Kolhapuri coconut-chilli gravy.', 270, true, true, 'curry', 9),
    ('Breads', 'Butter Naan', 'Soft tandoor-baked bread brushed with butter.', 60, true, true, 'tandoor', 10),
    ('Breads', 'Garlic Naan', 'Naan topped with roasted garlic and coriander.', 75, true, true, 'tandoor', 11),
    ('Breads', 'Tandoori Roti', 'Whole-wheat flatbread baked in the clay oven.', 40, true, true, 'tandoor', 12),
    ('Breads', 'Laccha Paratha', 'Flaky layered whole-wheat paratha.', 65, true, true, 'tandoor', 13),
    ('Rice', 'Jeera Rice', 'Basmati rice tempered with cumin and ghee.', 180, true, true, 'curry', 14),
    ('Rice', 'Veg Biryani', 'Fragrant basmati layered with vegetables, saffron and mint. Served with raita.', 290, true, true, 'curry', 15),
    ('Rice', 'Chicken Dum Biryani', 'Sealed-pot biryani with marinated chicken and saffron. Served with raita.', 360, false, true, 'curry', 16),
    ('Drinks', 'Sweet Lassi', 'Thick chilled yogurt drink, lightly sweetened.', 110, true, true, 'drinks', 17),
    ('Drinks', 'Masala Chaas', 'Spiced buttermilk with roasted cumin and mint.', 80, true, true, 'drinks', 18),
    ('Drinks', 'Fresh Lime Soda', 'Sweet, salted or mixed.', 90, true, true, 'drinks', 19),
    ('Drinks', 'Masala Chai', 'Ginger and cardamom tea, brewed strong.', 60, true, true, 'drinks', 20),
    ('Desserts', 'Gulab Jamun', 'Two warm milk dumplings in cardamom syrup.', 120, true, true, 'desserts', 21),
    ('Desserts', 'Rasmalai', 'Soft cheese discs in saffron milk, topped with pistachio.', 150, true, true, 'desserts', 22),
    ('Desserts', 'Gajar Halwa', 'Slow-cooked carrot pudding with khoya and almonds.', 140, true, true, 'desserts', 23)
) v(category, name, description, price, is_veg, is_available, station, ord)
join public.menu_categories c on c.restaurant_id = '00000000-0000-0000-0000-0000000000a1' and c.name = v.category;

insert into public.restaurant_tables (restaurant_id, number, capacity, status, pos_x, pos_y)
select '00000000-0000-0000-0000-0000000000a1', number, capacity, status::public.table_status, pos_x, pos_y from (values
    (1, 2, 'available', 15, 25), (2, 2, 'available', 35, 25), (3, 4, 'available', 56, 25),
    (4, 6, 'available', 82, 27), (5, 4, 'available', 15, 52), (6, 4, 'available', 38, 52),
    (7, 4, 'available', 62, 52), (8, 2, 'available', 87, 56), (9, 6, 'available', 22, 80),
    (10, 8, 'available', 60, 80)
) v(number, capacity, status, pos_x, pos_y);
