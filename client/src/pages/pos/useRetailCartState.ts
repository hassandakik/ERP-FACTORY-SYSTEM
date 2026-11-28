import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CartLine, RetailPosItem, ScanOutcome } from "./retailPosTypes";

/** Retail sales never borrow stock from another location or oversell. */
export function retailUnitsRemaining(item: Pick<RetailPosItem, "quantity">, inCart: number): number {
  return Math.max(0, Math.floor(item.quantity - inCart));
}

export function retailCartWithinStock(cart: readonly CartLine[]): boolean {
  return cart.every((line) => Number.isFinite(line.cartQuantity) &&
    Number.isFinite(line.quantity) && line.cartQuantity > 0 && line.cartQuantity <= line.quantity);
}

/** Synchronous, pure cart transition shared by scans, picks and the + button. */
export function addRetailCartItem(cart: CartLine[], item: RetailPosItem, quantity = 1): {
  cart: CartLine[];
  outcome: ScanOutcome;
} {
  const existing = cart.find((line) => line.variantId === item.variantId);
  const inCart = existing?.cartQuantity ?? 0;
  const nextQuantity = inCart + quantity;
  if (!Number.isSafeInteger(quantity) || quantity <= 0 ||
      !Number.isFinite(item.quantity) || nextQuantity > item.quantity) {
    // A fresh scan may reveal that stock was reduced elsewhere. Preserve the
    // cart quantity and flag it as unavailable rather than silently dropping units.
    const next = existing && Number.isFinite(item.quantity) && existing.quantity !== item.quantity
      ? cart.map((line) => line.variantId === item.variantId ? { ...line, quantity: item.quantity } : line)
      : cart;
    return { cart: next, outcome: { status: "out", item, cartQuantity: inCart } };
  }
  const next = existing
    ? cart.map((line) => line.variantId === item.variantId ? {
        ...line,
        ...item,
        cartQuantity: nextQuantity,
        priceOverride: line.priceOverride,
        discountType: line.discountType,
        discountValue: line.discountValue,
        discountReason: line.discountReason,
      } : line)
    : [...cart, { ...item, cartQuantity: quantity }];
  return { cart: next, outcome: { status: "added", item, cartQuantity: nextQuantity } };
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
  const addCartItem = useCallback((item: RetailPosItem, quantity = 1): ScanOutcome => {
    const result = addRetailCartItem(current.current, item, quantity);
    if (result.cart !== current.current) setCart(result.cart);
    return result.outcome;
  }, [setCart]);
  return { cart, setCart, addCartItem };
}
