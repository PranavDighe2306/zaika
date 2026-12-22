/** Guest-facing wording for each order status, and where it sits on the progress bar. */
export const ORDER_STATUS = {
  pending:   { label: 'Order received',  hint: 'Waiting for the restaurant to accept it.', step: 0, tone: 'wait' },
  accepted:  { label: 'Accepted',        hint: 'The kitchen has your order.',              step: 0, tone: 'go' },
  preparing: { label: 'Being prepared',  hint: 'Your food is being cooked.',               step: 1, tone: 'go' },
  ready:     { label: 'Ready',           hint: 'On its way to your table.',                step: 2, tone: 'go' },
  served:    { label: 'Served',          hint: 'Enjoy your meal!',                         step: 3, tone: 'done' },
  completed: { label: 'Completed',       hint: 'Thank you for dining with us.',            step: 3, tone: 'done' },
  cancelled: { label: 'Cancelled',       hint: 'This order was cancelled. Ask a waiter if this is unexpected.', step: -1, tone: 'bad' },
};

export const STEPS = ['Received', 'Preparing', 'Ready', 'Served'];
