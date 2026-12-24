/**
 * Raw-stock offload form state. Selecting a container prefills the offload
 * with the container's cost, currency and charges; the rules below decide
 * which account each charge is credited to and which FX rate prices it, so a
 * regression here misstates landed cost without any visible error:
 *
 *  - freight credits the explicit freight supplier, else the company's own
 *    account, and never falls back to the DR expense account
 *  - a non-USD freight / other-charge / commission currency fetches its own
 *    live USD rate instead of posting at 1
 *  - a commission in a third currency uses that currency's rate, not the
 *    container's; a confirmed stored commission rate wins
 *  - a PARTIALLY_RECEIVED container defaults to the remaining kg, uses the
 *    fixed landed rate and locks every charge
 */
import { defined } from "@shared/defined";
import { act, renderHook, waitFor } from "@testing-library/react";

const fx = vi.hoisted(() => ({ rates: {} as Record<string, number | null>, calls: [] as string[] }));
vi.mock("@/lib/factoryApi", () => ({
  factoryApiRequest: vi.fn(async (_method: string, url: string) => {
    fx.calls.push(url);
    // /fx-rates/latest/EUR, or /fx-rates/EUR/2026-09-20 for the rate of a date.
    const ccy = defined(/fx-rates\/(?:latest\/)?([A-Z]{3})/.exec(url), url)[1];
    const rate = fx.rates[ccy];
    if (rate === undefined) throw new Error("network");
    return { ok: rate !== null, json: async () => ({ rate, date: "2026-09-20" }) };
  }),
}));

import { useOffloadFormState } from "@/pages/factory/production-raw-stock/useOffloadFormState";
import { buildOffloadPayload, materialRateMissing } from "@/pages/factory/production-raw-stock/offloadFormCalculations";
import type { OffloadContainer } from "@/pages/factory/production-raw-stock/offloadDialogTypes";

const suppliers = [
  { id: 7, name: "Broker Bob" },
  { id: 8, name: "Freight Co" },
];

const containers: OffloadContainer[] = [
  {
    id: 1,
    status: "ARRIVED",
    totalKg: "20000",
    currencyCode: "AUD",
    fxRateToUsd: "0.67",
    ratePerKg: "0.5",
    freight: "900",
    freightCurrencyCode: "AUD",
    freightSupplierId: 8,
    freightAccountId: 99,
    otherCharges: "120",
    otherChargesCurrencyCode: "USD",
    otherChargesAccountId: 44,
    commissionAmount: "300",
    commissionCurrencyCode: "EUR",
    commissionSupplierId: 7,
  },
  {
    id: 2,
    status: "ARRIVED",
    totalKg: "1000",
    currencyCode: "USD",
    fxRateToUsd: "1",
    ratePerKg: "1.2",
    freight: "0",
    freightPaidBy: "own",
    freightOwnAccountId: 55,
    commissionAmount: "80",
    commissionCurrencyCode: "EUR",
    commissionFxRateToUsd: "1.1",
    commissionFxRateConfirmed: true,
  },
  {
    id: 3,
    status: "PARTIALLY_RECEIVED",
    totalKg: "10000",
    actualReceivedKg: "6000",
    currencyCode: "USD",
    fxRateToUsd: "1",
    ratePerKg: "0.9",
    fixedCostPerKgUsd: "0.95",
    freight: "500",
  },
];

beforeEach(() => {
  fx.rates = { EUR: 1.18, GBP: 1.27, AUD: 0.67 };
  fx.calls = [];
});

function setup() {
  return renderHook(({ open }) => useOffloadFormState(open, containers, suppliers), { initialProps: { open: true } });
}

describe("container prefill", () => {
  it("prefills cost, charges and credit destinations from a fresh container", async () => {
    const { result } = setup();
    act(() => result.current.handleContainerSelect("1"));

    const f = result.current.fields;
    expect(f).toMatchObject({
      selectedContainerId: "1",
      currencyCode: "AUD",
      fxRateToUsd: "0.67",
      costPerKg: "0.5",
      actualReceivedKg: "20000",
      freight: "900",
      freightFromContainer: true,
      freightCurrencyCode: "AUD",
      freightFxRate: "0.67",
      // Explicit freight supplier, never the DR expense account (99).
      freightAccountId: "SUP:8",
      otherCharges: "120",
      otherChargesCurrencyCode: "USD",
      otherChargesFxRate: "1",
      otherChargesAccountId: "44",
      commissionType: "FIXED",
      commissionRate: "300",
      commissionPersonName: "Broker Bob",
      containerCommissionCcy: "EUR",
    });
    expect(result.current.isSubsequentReceipt).toBe(false);

    // EUR commission on an AUD container resolves EUR/USD, not AUD/USD.
    await waitFor(() => expect(result.current.fields.commissionFxRate).toBe("1.18"));
    expect(result.current.fields.commissionFxEffectiveDate).toBe("2026-09-20");
    expect(fx.calls).toContain("/api/factory/fx-rates/latest/EUR");
  });

  it("credits freight to the company's own account and keeps a confirmed stored commission rate", () => {
    const { result } = setup();
    act(() => result.current.handleContainerSelect("2"));

    expect(result.current.fields.freightAccountId).toBe("55");
    expect(result.current.fields.freight).toBe("");
    expect(result.current.fields.freightFromContainer).toBe(false);
    expect(result.current.fields.commissionFxRate).toBe("1.1");
    expect(result.current.fields.commissionPersonName).toBe("Commission");
  });

  it("defaults a partial receipt to the remaining kg at the fixed landed rate and locks charges", () => {
    const { result } = setup();
    act(() => result.current.handleContainerSelect("1"));
    act(() => result.current.handleContainerSelect("3"));

    const f = result.current.fields;
    expect(result.current.isSubsequentReceipt).toBe(true);
    expect(f.actualReceivedKg).toBe("4000.000");
    expect(f.costPerKg).toBe("0.95");
    expect(f).toMatchObject({
      freight: "",
      freightAccountId: "",
      otherCharges: "",
      commissionPersonName: "",
      commissionRate: "",
      dutyAmount: "",
      additionalCharges: [],
    });
    expect(result.current.partialReceiptInfo).not.toBeNull();

    act(() => result.current.setActualReceivedKg("1000"));
    expect(result.current.receiptValue).not.toBeNull();
  });

  it("ignores an unknown container id beyond recording the selection", () => {
    const { result } = setup();
    act(() => result.current.handleContainerSelect("404"));
    expect(result.current.fields.selectedContainerId).toBe("404");
    expect(result.current.fields.costPerKg).toBe("");
  });
});

describe("a container without a rate of its own", () => {
  const unpriced: OffloadContainer = {
    id: 6,
    status: "ARRIVED",
    totalKg: "1000",
    currencyCode: "AUD",
    fxRateToUsd: "1",
    ratePerKg: "2",
  };
  const choose = () => {
    const view = renderHook(() => useOffloadFormState(true, [unpriced], suppliers));
    act(() => view.result.current.handleContainerSelect("6"));
    return view.result;
  };

  it("is priced at the rate of the offload date, again when the date changes", async () => {
    const result = choose();
    await waitFor(() => expect(result.current.fields.fxRateToUsd).toBe("0.67"));
    expect(result.current.estimatedAvgCostKg).toBeCloseTo(1.34);
    fx.rates.AUD = 0.7;
    act(() => result.current.setOffloadDate("2026-08-01"));
    await waitFor(() => expect(result.current.fields.fxRateToUsd).toBe("0.7"));
    expect(fx.calls).toContain("/api/factory/fx-rates/AUD/2026-08-01");
    expect(materialRateMissing(result.current.fields)).toBe(false);
  });

  it("is never priced at 1 when no rate can be found", async () => {
    fx.rates = {};
    const result = choose();
    await waitFor(() => expect(fx.calls.some((url) => url.includes("/fx-rates/AUD/"))).toBe(true));
    await waitFor(() => expect(result.current.fields.fxRateToUsd).toBe(""));
    expect(materialRateMissing(result.current.fields)).toBe(true);
    expect(result.current.estimatedAvgCostKg).toBeNull();
    expect(buildOffloadPayload(result.current.fields, "key").fxRateToUsd).toBe("");
  });
});

describe("currency changes", () => {
  it("fetches a live rate when freight or other charges move off USD, and resets to 1 on USD", async () => {
    const { result } = setup();
    act(() => result.current.setFreightCurrencyCode("GBP"));
    await waitFor(() => expect(result.current.fields.freightFxRate).toBe("1.27"));
    expect(result.current.fields.freightFxRateLoading).toBe(false);

    act(() => result.current.setOtherChargesCurrencyCode("EUR"));
    await waitFor(() => expect(result.current.fields.otherChargesFxRate).toBe("1.18"));

    act(() => result.current.setFreightCurrencyCode("USD"));
    expect(result.current.fields.freightFxRate).toBe("1");
  });

  it("leaves the rate empty, to be typed, when the rate lookup fails", async () => {
    fx.rates = {};
    const { result } = setup();
    act(() => result.current.setFreightCurrencyCode("GBP"));
    await waitFor(() => expect(result.current.fields.freightFxRateLoading).toBe(false));
    expect(result.current.fields).toMatchObject({ freightFxRate: "", freightFxRateManual: true });
    act(() => result.current.setFreightFxRate("1.3"));
    expect(result.current.fields).toMatchObject({ freightFxRate: "1.3", freightFxRateManual: true });
    act(() => result.current.setFreightCurrencyCode("USD"));
    expect(result.current.fields).toMatchObject({ freightFxRate: "1", freightFxRateManual: false });
  });
});

describe("additional charges", () => {
  it("adds, edits, re-prices and removes charge rows", async () => {
    const { result } = setup();
    act(() => result.current.handleAddAdditionalCharge());
    const id = result.current.fields.additionalCharges[0].id;

    act(() => result.current.handleUpdateAdditionalCharge(id, "description", "Fumigation"));
    act(() => result.current.handleUpdateAdditionalCharge(id, "amount", "75"));
    act(() => result.current.handleUpdateAdditionalCharge(id, "currencyCode", "EUR"));
    expect(result.current.fields.additionalCharges[0]).toMatchObject({ fxRateLoading: true, fxRate: "" });
    await waitFor(() => expect(result.current.fields.additionalCharges[0].fxRate).toBe("1.18"));
    expect(result.current.fields.additionalCharges[0]).toMatchObject({
      description: "Fumigation",
      amount: "75",
      currencyCode: "EUR",
      fxRateLoading: false,
    });

    act(() => result.current.handleUpdateAdditionalCharge(id, "currencyCode", "USD"));
    expect(result.current.fields.additionalCharges[0]).toMatchObject({ currencyCode: "USD", fxRate: "1" });

    fx.rates = {};
    act(() => result.current.handleUpdateAdditionalCharge(id, "currencyCode", "CHF"));
    await waitFor(() => expect(result.current.fields.additionalCharges[0].fxRateLoading).toBe(false));
    expect(result.current.fields.additionalCharges[0]).toMatchObject({ fxRate: "", fxRateManual: true });

    act(() => result.current.handleRemoveAdditionalCharge(id));
    expect(result.current.fields.additionalCharges).toEqual([]);
  });
});

describe("idempotency key", () => {
  it("is cleared when the dialog closes and when a partial-receipt container is chosen", () => {
    const { result, rerender } = setup();
    result.current.idempotencyKeyRef.current = "key-1";
    rerender({ open: false });
    expect(result.current.idempotencyKeyRef.current).toBeNull();

    rerender({ open: true });
    result.current.idempotencyKeyRef.current = "key-2";
    act(() => result.current.handleContainerSelect("3"));
    expect(result.current.idempotencyKeyRef.current).toBeNull();
  });
});

describe("estimated average cost", () => {
  it("recomputes from the selected container and received weight", () => {
    const { result } = setup();
    const before = result.current.estimatedAvgCostKg;
    act(() => result.current.handleContainerSelect("2"));
    expect(result.current.estimatedAvgCostKg).not.toEqual(before);
  });
});

describe("commission FX defaults and failed lookups", () => {
  const extraContainers: OffloadContainer[] = [
    {
      id: 4,
      status: "ARRIVED",
      totalKg: "500",
      currencyCode: "EUR",
      fxRateToUsd: "1.15",
      ratePerKg: "2",
      freight: "40",
      freightCurrencyCode: "USD",
      commissionAmount: "25",
      commissionCurrencyCode: "usd",
    },
    {
      id: 5,
      status: "ARRIVED",
      totalKg: "800",
      currencyCode: "AUD",
      fxRateToUsd: "0.66",
      ratePerKg: "1",
      commissionAmount: "60",
      // A stored but unconfirmed rate must not win over the container's own FX.
      commissionFxRateToUsd: "0.7",
      commissionFxRateConfirmed: false,
    },
  ];

  function setupWith(list: OffloadContainer[]) {
    return renderHook(() => useOffloadFormState(true, list, suppliers));
  }

  it("prices a USD commission at 1 and leaves freight without a credit destination when none is named", () => {
    const { result } = setupWith(extraContainers);
    act(() => result.current.handleContainerSelect("4"));

    expect(result.current.fields).toMatchObject({
      freight: "40",
      freightCurrencyCode: "USD",
      freightFxRate: "1",
      freightAccountId: "",
      containerCommissionCcy: "USD",
      commissionRate: "25",
      commissionFxRate: "1",
      commissionFxEffectiveDate: null,
    });
    expect(fx.calls).not.toContain("/api/factory/fx-rates/latest/USD");
  });

  it("reuses the container FX for a same-currency commission when the stored rate is unconfirmed", () => {
    const { result } = setupWith(extraContainers);
    act(() => result.current.handleContainerSelect("5"));

    expect(result.current.fields.containerCommissionCcy).toBe("AUD");
    expect(result.current.fields.commissionFxRate).toBe("0.66");
    expect(result.current.fields.commissionFxEffectiveDate).toBeNull();
  });

  it("leaves the other-charges and commission rates empty when their lookups fail", async () => {
    fx.rates = {};
    const { result } = setup();

    act(() => result.current.setOtherChargesCurrencyCode("GBP"));
    await waitFor(() => expect(fx.calls).toContain("/api/factory/fx-rates/latest/GBP"));
    await waitFor(() => expect(result.current.fields.otherChargesFxRateLoading).toBe(false));
    expect(result.current.fields).toMatchObject({ otherChargesFxRate: "", otherChargesFxRateManual: true });

    act(() => result.current.handleContainerSelect("1"));
    await waitFor(() => expect(fx.calls).toContain("/api/factory/fx-rates/latest/EUR"));
    await waitFor(() => expect(result.current.fields.commissionFxRateLoading).toBe(false));
    // The EUR commission on an AUD container stays unpriced rather than borrowing AUD/USD.
    expect(result.current.fields.commissionFxRate).toBe("");
  });
});
