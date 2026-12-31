/** Where each role lands after sign-in, and which roles may open each area. */
export const ROLE_HOME = { admin: '/admin', manager: '/admin', waiter: '/staff', kitchen: '/staff' };

export const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', waiter: 'Staff', kitchen: 'Staff' };

export const ACCESS = {
  admin: ['admin', 'manager'],
  adminOnly: ['admin'],
  staff: ['admin', 'manager', 'waiter', 'kitchen'],
  kitchen: ['admin', 'manager', 'waiter', 'kitchen'],
};
// These checks only decide what the UI shows. Row Level Security in the database is what enforces access.
