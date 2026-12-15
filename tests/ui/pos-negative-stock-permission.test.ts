/**
 * POS negative-stock permission on the client: the active-company /api/auth/me
 * value wins over the route's POS user, and an out-of-stock item is refused with
 * the zero-stock alert unless negative selling is allowed. The server re-checks
 * under a row lock (tests/pos-sale-stock-lock.test.ts) and /api/auth/me is reset on
 * a company switch (tests/ui/company-query-scope.test.ts).
 */
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePosRowCalculations } from "@/pages/pos/hooks/usePosRowCalculations";
import type { AuthMe } from "@shared/apiTypes";

function sellable(
  stock: number,
  authUser?: Pick<AuthMe, "canSellNegativeStock">,
  posUser?: Pick<AuthMe, "canSellNegativeStock">
) {
  const setZeroStockItem = vi.fn();
  const setZeroStockAlert = vi.fn();
  const { result } = renderHook(() =>
    usePosRowCalculations({
      rows: [],
      activeRow: 0,
      setRows: vi.fn(),
      setSearchTerm: vi.fn(),
      setZeroStockItem,
      setZeroStockAlert,
      lastSoldPrices: {},
      activeCurrency: "USD",
      exchangeRate: 1,
      // The hook reads only canSellNegativeStock from either user.
      authUser: authUser as AuthMe | undefined,
      posUser: posUser as AuthMe | undefined,
      focusCell: vi.fn(),
    })
  );
  const allowed = result.current.ensureItemSellable({
    code: "LB",
    name: "Last bale",
    stock,
    price: 0,
    configuredPrice: 0,
    stockItemId: 1,
  });
  return { allowed, alerted: setZeroStockAlert.mock.calls.length > 0, item: setZeroStockItem.mock.calls[0]?.[0] };
}

describe("POS negative-stock permission", () => {
  it("lets in-stock items through for everyone", () => {
    expect(sellable(3, { canSellNegativeStock: false })).toEqual({ allowed: true, alerted: false, item: undefined });
  });

  it("refuses an out-of-stock item and raises the zero-stock alert without the permission", () => {
    expect(sellable(0)).toEqual({ allowed: false, alerted: true, item: "Last bale" });
    expect(sellable(-2, { canSellNegativeStock: false })).toMatchObject({ allowed: false, alerted: true });
  });

  it("uses the refreshed active-company session over the route's POS user", () => {
    expect(sellable(0, { canSellNegativeStock: false }, { canSellNegativeStock: true }).allowed).toBe(false);
    expect(sellable(0, { canSellNegativeStock: true }, { canSellNegativeStock: false }).allowed).toBe(true);
    expect(sellable(0, undefined, { canSellNegativeStock: true }).allowed).toBe(true);
  });
});
