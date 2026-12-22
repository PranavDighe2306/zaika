import { createContext, useContext, useMemo, useReducer } from 'react';
import { calcTotals } from '../lib/money.js';

const CartContext = createContext(null);

function reducer(state, action) {
  switch (action.type) {
    case 'add': {
      if (!action.item.is_available) return state;
      const existing = state[action.item.id];
      return { ...state, [action.item.id]: { item: action.item, qty: (existing?.qty ?? 0) + 1 } };
    }
    case 'dec': {
      const line = state[action.id];
      if (!line) return state;
      if (line.qty <= 1) {
        const { [action.id]: _removed, ...rest } = state;
        return rest;
      }
      return { ...state, [action.id]: { ...line, qty: line.qty - 1 } };
    }
    case 'remove': {
      const { [action.id]: _removed, ...rest } = state;
      return rest;
    }
    case 'clear':
      return {};
    default:
      return state;
  }
}

export function CartProvider({ children, rates }) {
  const [state, dispatch] = useReducer(reducer, {});

  const value = useMemo(() => {
    const lines = Object.values(state);
    return {
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      totals: calcTotals(lines, rates),
      qtyOf: (id) => state[id]?.qty ?? 0,
      add: (item) => dispatch({ type: 'add', item }),
      decrement: (id) => dispatch({ type: 'dec', id }),
      remove: (id) => dispatch({ type: 'remove', id }),
      clear: () => dispatch({ type: 'clear' }),
    };
  }, [state, rates]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
