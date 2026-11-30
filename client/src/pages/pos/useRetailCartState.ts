import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CartLine, RetailPosItem, ScanOutcome } from "./retailPosTypes";

/** Retail sales never borrow stock from another location or oversell. */
export function retailUnitsRemaining(item: Pick<RetailPosItem, "quantity">, inCart: number): number {
  if (!Number.isFinite(item.quantity) || !Number.isFinite(inCart)) return 0;
  return Math.max(0, Math.floor(item.quantity - inCart));
}

export function retailCartWithinStock(cart: readonly CartLine[]): boolean {
  return cart.every((line) => Number.isFinite(line.cartQuantity) &&
    Number.isFinite(line.quantity) && line.cartQuantity > 0 && line.cartQuantity <= line.quantity);
}

/** Synchronous, pure cart transition shared by scans, picks and the + button. */
export function addRetailCartItem(cart: CartLine[], item: RetailPosItem, quantity = 1, freshStock = false): {
  cart: CartLine[];
  outcome: ScanOutcome;
} {
  const existing = cart.find((line) => line.variantId === item.variantId);
  const inCart = existing?.cartQuantity ?? 0;
  const nextQuantity = inCart + quantity;
  // A cached picker must not raise a lower stock count observed by a fresh scan.
  const available = existing && !freshStock ? Math.min(existing.quantity, item.quantity) : item.quantity;
  const observed = available === item.quantity ? item : { ...item, quantity: available };
  if (!Number.isSafeInteger(quantity) || quantity <= 0 ||
      !Number.isFinite(available) || nextQuantity > available) {
    // A fresh scan may reveal that stock was reduced elsewhere. Preserve the
    // cart quantity and flag it as unavailable rather than silently dropping units.
    const next = existing && Number.isFinite(available) && existing.quantity !== available
      ? cart.map((line) => line.variantId === item.variantId ? { ...line, quantity: available } : line)
      : cart;
    return { cart: next, outcome: { status: "out", item: observed, cartQuantity: inCart } };
  }
  const next = existing
    ? cart.map((line) => line.variantId === item.variantId ? {
        ...line,
        ...observed,
        cartQuantity: nextQuantity,
        priceOverride: line.priceOverride,
        discountType: line.discountType,
        discountValue: line.discountValue,
        discountReason: line.discountReason,
      } : line)
    : [...cart, { ...observed, cartQuantity: quantity }];
  return { cart: next, outcome: { status: "added", item: observed, cartQuantity: nextQuantity } };
}

/**
 * Event handlers can receive multiple scans before React renders. Every cart
 * operation updates this single synchronous snapshot first, including removes,
 * price edits, location resets and completed sales. No effects run in a React updater.
 */
export function useRetailCartState() {
  const [cart, setRenderedCart] = useState<CartLine[]>([]);
  const current = useRef<CartLine[]>([]);
  const setCart = useCallback<Dispatch<SetStateAction<CartLine[]>>>((update) => {
    const next = typeof update === "function" ? update(current.current) : update;
    current.current = next;
    setRenderedCart(next);
  }, []);
  const addCartItem = useCallback((item: RetailPosItem, quantity = 1, freshStock = false): ScanOutcome => {
    const result = addRetailCartItem(current.current, item, quantity, freshStock);
    if (result.cart !== current.current) setCart(result.cart);
    return result.outcome;
  }, [setCart]);
  return { cart, setCart, addCartItem };
}
