import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ShoppingBag } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { formatPaise } from '../../lib/money.js';

/** Floating summary above the tab bar. Appears when the cart has items. */
export default function CartBar() {
  const { count, totals } = useCart();
  const { token } = useParams();

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          className="fixed inset-x-0 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-10 px-4"
          initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
        >
          <Link
            to={`/t/${token}/cart`}
            className="btn btn-primary-glow mx-auto flex max-w-lg justify-between !rounded-2xl !py-3.5"
          >
            <span className="flex items-center gap-2"><ShoppingBag size={18} /> {count} {count === 1 ? 'item' : 'items'}</span>
            <span>View cart · {formatPaise(totals.subtotal)}</span>
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
