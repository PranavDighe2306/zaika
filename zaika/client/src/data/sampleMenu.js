/**
 * TEMPORARY SAMPLE DATA (Phase 2 only).
 * Everything in this file is replaced by Supabase queries in Phases 4-5.
 * Prices are whole rupees. `image_url` is null until admins upload photos (Phase 4).
 */

export const sampleSession = {
  restaurant: { name: 'Zaika Kitchen', city: 'Chhatrapati Sambhajinagar' },
  table: { number: 5 },
};

/** GST for dine-in restaurants: 5% total, shown as CGST + SGST. */
export const TAX = { cgstRate: 0.025, sgstRate: 0.025 };

export const categories = [
  { id: 'starters', name: 'Starters' },
  { id: 'main', name: 'Main Course' },
  { id: 'breads', name: 'Breads' },
  { id: 'rice', name: 'Rice' },
  { id: 'drinks', name: 'Drinks' },
  { id: 'desserts', name: 'Desserts' },
];

// [id, category_id, name, description, price, isVeg, isAvailable]
const rows = [
  ['s1', 'starters', 'Paneer Tikka', 'Cottage cheese marinated in yogurt and spices, charred in the tandoor.', 280, true, true],
  ['s2', 'starters', 'Hara Bhara Kebab', 'Spinach, peas and potato patties, pan-seared with mint chutney.', 220, true, true],
  ['s3', 'starters', 'Chicken Tikka', 'Boneless chicken in a smoky red marinade, served with onion rings.', 320, false, true],
  ['s4', 'starters', 'Amritsari Fish Fry', 'Ajwain-spiced batter-fried fish with lemon and chaat masala.', 360, false, false],
  ['m1', 'main', 'Paneer Makhani', 'Paneer cubes in a silky tomato, butter and cream gravy.', 320, true, true],
  ['m2', 'main', 'Dal Makhani', 'Black lentils simmered overnight, finished with butter and cream.', 280, true, true],
  ['m3', 'main', 'Butter Chicken', 'Tandoori chicken in a mild, buttery tomato gravy.', 380, false, true],
  ['m4', 'main', 'Mutton Rogan Josh', 'Slow-cooked Kashmiri-style mutton with whole spices.', 460, false, true],
  ['m5', 'main', 'Kadai Paneer', 'Paneer with peppers and onions in a freshly ground masala.', 310, true, true],
  ['m6', 'main', 'Veg Kolhapuri', 'Mixed vegetables in a fiery Kolhapuri coconut-chilli gravy.', 270, true, true],
  ['b1', 'breads', 'Butter Naan', 'Soft tandoor-baked bread brushed with butter.', 60, true, true],
  ['b2', 'breads', 'Garlic Naan', 'Naan topped with roasted garlic and coriander.', 75, true, true],
  ['b3', 'breads', 'Tandoori Roti', 'Whole-wheat flatbread baked in the clay oven.', 40, true, true],
  ['b4', 'breads', 'Laccha Paratha', 'Flaky layered whole-wheat paratha.', 65, true, true],
  ['r1', 'rice', 'Jeera Rice', 'Basmati rice tempered with cumin and ghee.', 180, true, true],
  ['r2', 'rice', 'Veg Biryani', 'Fragrant basmati layered with vegetables, saffron and mint. Served with raita.', 290, true, true],
  ['r3', 'rice', 'Chicken Dum Biryani', 'Sealed-pot biryani with marinated chicken and saffron. Served with raita.', 360, false, true],
  ['d1', 'drinks', 'Sweet Lassi', 'Thick chilled yogurt drink, lightly sweetened.', 110, true, true],
  ['d2', 'drinks', 'Masala Chaas', 'Spiced buttermilk with roasted cumin and mint.', 80, true, true],
  ['d3', 'drinks', 'Fresh Lime Soda', 'Sweet, salted or mixed.', 90, true, true],
  ['d4', 'drinks', 'Masala Chai', 'Ginger and cardamom tea, brewed strong.', 60, true, true],
  ['e1', 'desserts', 'Gulab Jamun', 'Two warm milk dumplings in cardamom syrup.', 120, true, true],
  ['e2', 'desserts', 'Rasmalai', 'Soft cheese discs in saffron milk, topped with pistachio.', 150, true, true],
  ['e3', 'desserts', 'Gajar Halwa', 'Slow-cooked carrot pudding with khoya and almonds.', 140, true, true],
];

export const menuItems = rows.map(([id, category_id, name, description, price, is_veg, is_available]) => ({
  id, category_id, name, description, price, is_veg, is_available, image_url: null,
}));
