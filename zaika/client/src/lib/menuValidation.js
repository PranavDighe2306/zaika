/** Returns { field: message }. Empty object means the dish is valid. */
export function validateItem({ name, description, price, category_id }) {
  const errors = {};
  const n = (name ?? '').trim();
  if (!n) errors.name = 'Enter the dish name.';
  else if (n.length > 100) errors.name = 'Keep the name under 100 characters.';
  if ((description ?? '').length > 500) errors.description = 'Keep the description under 500 characters.';
  const p = Number(price);
  if (price === '' || price == null || Number.isNaN(p)) errors.price = 'Enter a price in rupees.';
  else if (p < 0 || p > 100000) errors.price = 'Price must be between ₹0 and ₹1,00,000.';
  else if (Math.round(p * 100) !== p * 100 && Math.abs(Math.round(p * 100) - p * 100) > 1e-6) errors.price = 'Use at most 2 decimal places.';
  if (!category_id) errors.category_id = 'Choose a category.';
  return errors;
}

export function validateCategory(name, existing, selfId) {
  const n = (name ?? '').trim();
  if (!n) return 'Enter a category name.';
  if (n.length > 60) return 'Keep it under 60 characters.';
  if (existing.some((c) => c.id !== selfId && c.name.toLowerCase() === n.toLowerCase())) return 'That category already exists.';
  return null;
}
