import {
  UtensilsCrossed, ShoppingBag, ClipboardList, Receipt,
  LayoutGrid, BellRing, ChefHat, BarChart3, BookOpen, Users, CreditCard, Table2,
} from 'lucide-react';

export const customerNav = [
  { to: '', label: 'Menu', icon: UtensilsCrossed, end: true },
  { to: 'cart', label: 'Cart', icon: ShoppingBag },
  { to: 'orders', label: 'Orders', icon: ClipboardList },
  { to: 'bill', label: 'Bill', icon: Receipt },
];

export const staffNav = [
  { to: '/staff', label: 'Floor', icon: LayoutGrid, end: true },
  { to: '/staff/orders', label: 'Orders', icon: ClipboardList },
  { to: '/staff/requests', label: 'Requests', icon: BellRing },
  { to: '/staff/billing', label: 'Billing', icon: CreditCard },
  { to: '/staff/more', label: 'Queue', icon: ClipboardList },
  { to: '/staff/help', label: 'Help', icon: BookOpen },
  { to: '/kitchen', label: 'Kitchen', icon: ChefHat },
];

export const kitchenNav = [
  { to: '/kitchen', label: 'All stations', icon: ChefHat, end: true },
  { to: '/staff', label: 'Floor', icon: LayoutGrid, end: true },
];

export const adminNav = [
  { to: '/admin', label: 'Analytics', icon: BarChart3, end: true },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList },
  { to: '/admin/help', label: 'Help', icon: BookOpen },
  { to: '/admin/floor', label: 'Floor & tables', icon: Table2 },
  { to: '/admin/menu', label: 'Menu', icon: BookOpen },
  { to: '/admin/team', label: 'Team', icon: Users, roles: ['admin'] },
];
