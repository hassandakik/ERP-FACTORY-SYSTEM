/**
 * The ERP POS sale screen is composed from feature hooks that talk through
 * small typed boundaries (client/src/pages/pos/sale). These cases pin the pure
 * ones directly: what a sale check sends or refuses, which currency and rate a
 * sale uses, and the WhatsApp status a new sale leaves behind.
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { preparePosSale, type PosSaleInput } from "@/pages/pos/sale/preparePosSale";
import { resolvePosSaleCurrency, type PosSaleCurrencyInput } from "@/pages/pos/sale/usePosSaleCurrency";
import { usePosWhatsApp } from "@/pages/pos/hooks/usePosWhatsApp";

const SHOP = { id: 7, name: "Market Shop", code: "MS", city: null, state: null, country: null };
const line = (over: Record<string, unknown> = {}) => ({
  id: "1",
  itemName: "Rice",
  stockItemId: 11,
  quantity: 2,
  rate: 5,
  rateUSD: 5,
  amount: 10,
  ...over,
});

function sale(over: Partial<PosSaleInput> = {}): PosSaleInput {
  return {
    rows: [line()] as never,
    isCreditSale: false,
    paymentAccountType: "cash",
    paymentAccountId: "31",
    selectedCustomerId: "",
    notes: "",
    saleDate: "2026-12-01",
    activeCurrency: "USD",
    exchangeRate: 1,
    activeLocation: SHOP,
    clientSaleId: "client-1",
    ...over,
  };
}

describe("preparePosSale", () => {
  it("builds a new cash sale with its request identity and the cashier's open shift", () => {
    const check = preparePosSale(sale({ posUser: { id: 3 } as never, currentShift: { id: 55 } as never }));
    expect(check).toEqual({
      ok: true,
      payload: expect.objectContaining({
        locationId: 7,
        shiftId: 55,
        clientSaleId: "client-1",
        paymentAccountType: "cash",
        paymentAccountId: 31,
        currency: "USD",
        items: [expect.objectContaining({ stockItemId: 11, quantity: "2", rate: "5.000000" })],
      }),
    });
  });

  it("keeps a USD-origin edit in USD while the grid displays Kwacha", () => {
    const check = preparePosSale(
      sale({
        editVoucherId: "9",
        editVoucher: { currency: "USD", locationId: 7 },
        activeCurrency: "ZMW",
        exchangeRate: 20.8,
        rows: [line({ rate: 104, rateUSD: 5, amount: 208 })] as never,
      })
    );
    expect(check.ok && check.payload).toMatchObject({
      currency: "USD",
      exchangeRate: undefined,
      items: [expect.objectContaining({ rate: "5.000000", originalCurrencyRate: undefined })],
    });
  });

  it("posts a credit sale against the chosen customer", () => {
    const check = preparePosSale(sale({ isCreditSale: true, paymentAccountId: null, selectedCustomerId: "61" }));
    expect(check.ok && check.payload).toMatchObject({ paymentAccountType: "credit", paymentAccountId: 61 });
  });

  it("names the line to fix when an item was typed but not picked", () => {
    const rows = [line(), line({ id: "2", itemName: "Typed only", stockItemId: 0 })] as never;
    expect(preparePosSale(sale({ rows }))).toMatchObject({ ok: false, title: "Invalid item", invalidRow: 1 });
  });

  it("refuses a sale with no payment account before looking at its lines", () => {
    expect(preparePosSale(sale({ paymentAccountId: null, rows: [] }))).toMatchObject({
      ok: false,
      description: "Please select a payment account",
    });
  });
});

describe("resolvePosSaleCurrency", () => {
  const base: PosSaleCurrencyInput = {
    displayCurrency: null,
    selectedCurrency: "USD",
    dailyExchangeRate: 1,
    datedZmwRate: null,
    isFetchingDatedZmwRate: false,
  };

  it("rings up in USD when no display currency is chosen", () => {
    expect(resolvePosSaleCurrency(base)).toEqual({ activeCurrency: "USD", exchangeRate: 1, editingLocalSale: false });
  });

  it("uses the sale date's approved Kwacha rate for a new sale, and none while it loads", () => {
    const zmw = { ...base, displayCurrency: "ZMW", selectedCurrency: "ZMW" as const, datedZmwRate: 20.5 };
    expect(resolvePosSaleCurrency(zmw)).toMatchObject({ activeCurrency: "ZMW", exchangeRate: 20.5 });
    expect(resolvePosSaleCurrency({ ...zmw, isFetchingDatedZmwRate: true }).exchangeRate).toBeNull();
  });

  it("shows a USD-origin edit in Kwacha without inventing a locked rate", () => {
    const edit = {
      ...base,
      displayCurrency: "ZMW",
      selectedCurrency: "ZMW" as const,
      dailyExchangeRate: 20.8,
      editVoucherId: "9",
      editVoucher: { currency: "USD", locationId: 7 },
    };
    expect(resolvePosSaleCurrency(edit)).toMatchObject({
      activeCurrency: "ZMW",
      exchangeRate: 20.8,
      editingUsdSale: true,
    });
    expect(resolvePosSaleCurrency({ ...edit, dailyExchangeRate: null })).toMatchObject({
      activeCurrency: "USD",
      exchangeRate: null,
    });
    expect(resolvePosSaleCurrency({ ...edit, selectedCurrency: "USD" })).toMatchObject({
      activeCurrency: "USD",
      exchangeRate: 20.8,
    });
  });

  it("supports the Mali CFA-base, USD-display company pair when editing", () => {
    expect(
      resolvePosSaleCurrency({
        ...base,
        baseCurrency: "CFA",
        displayCurrency: "USD",
        selectedCurrency: "CFA",
        dailyExchangeRate: 640,
        editVoucherId: "9",
        editVoucher: { currency: "CFA", exchangeRate: "605", locationId: 7 },
      })
    ).toMatchObject({ activeCurrency: "CFA", exchangeRate: 605, editingLocalSale: true });
  });

  it("edits a CFA sale at the rate it was sold at, never today's", () => {
    const edited = resolvePosSaleCurrency({
      ...base,
      displayCurrency: "CFA",
      selectedCurrency: "CFA",
      dailyExchangeRate: 640,
      editVoucherId: "9",
      editVoucher: { currency: "CFA", exchangeRate: "605", locationId: 7 } as never,
    });
    expect(edited).toEqual({ activeCurrency: "CFA", exchangeRate: 605, editingLocalSale: true });
  });
});

describe("usePosWhatsApp after a sale", () => {
  it("marks the stock send not configured when the shop has no group, and clears it for the next sale", () => {
    const { result } = renderHook(() =>
      usePosWhatsApp({ activeLocation: SHOP, savedSale: null, toast: () => undefined })
    );
    expect(result.current.stock.status).toBe("idle");
    act(() => result.current.afterNewSale(null));
    expect(result.current.stock.status).toBe("not_configured");
    expect(result.current.invoice.status).toBe("idle");
    act(() => result.current.reset());
    expect(result.current.stock.status).toBe("idle");
  });
});
