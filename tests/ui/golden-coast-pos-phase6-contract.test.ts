import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePosCheckout } from "../../client/src/pages/pos/hooks/usePosCheckout";
import { GoldenCoastPosReadinessAlert } from "../../client/src/pages/pos/pos-components/GoldenCoastPosReadinessAlert";
import {
  buildGoldenCoastPhase6SaleRequest,
  goldenCoastPhase6SaleFingerprint,
  normalizeGoldenCoastPhase6Sale,
} from "../../client/src/pages/pos/hooks/goldenCoastPhase6Pos";

const saleData = {
  locationId: 27,
  voucherDate: "2026-09-05",
  clientSaleId: "sale-client-id",
  notes: "Walk-in customer",
  paymentAccountType: "cash",
  paymentAccountId: 44,
  items: [
    {
      stockItemId: 101,
      quantity: "2",
      rate: "12.345678",
      stockItemName: "Coffee",
      stockItemCode: "COF-1",
      configuredPrice: 10,
    },
  ],
};

describe("Golden Coast POS Phase 6 frontend contract", () => {
  it("builds the strict Phase 6 request and keeps the request identity", () => {
    expect(buildGoldenCoastPhase6SaleRequest(saleData, "stable-request-id")).toEqual({
      locationId: 27,
      saleDate: "2026-09-05",
      customerName: "Walk-in customer",
      clientRequestId: "stable-request-id",
      notes: "Walk-in customer",
      lines: [
        {
          stockItemId: 101,
          qty: "2",
          unitPriceUsd: "12.35",
          description: "Coffee",
        },
      ],
    });
  });

  it("keeps payload fingerprints stable across request-id rotation", () => {
    const first = buildGoldenCoastPhase6SaleRequest(saleData, "first-request-id");
    const retry = buildGoldenCoastPhase6SaleRequest(saleData, "retry-request-id");

    expect(goldenCoastPhase6SaleFingerprint(first)).toBe(goldenCoastPhase6SaleFingerprint(retry));
  });

  it("adapts the revenue posting and replay response for the existing receipt", () => {
    const normalized = normalizeGoldenCoastPhase6Sale(
      {
        replayed: true,
        revenueUsd: null,
        cogsUsd: null,
        grossProfitUsd: null,
        specialLocationDeductionUsd: "10.00",
        lines: null,
        postings: [
          {
            role: "revenue",
            voucher: {
              id: 9001,
              voucherNumber: "GC-POS-9001",
              description: "Golden Coast Phase 6 POS sale",
            },
            entries: [],
          },
          { role: "cogs", voucher: { id: 9002 }, entries: [] },
        ],
      },
      saleData,
      { id: 27, name: "Main", code: "MAIN", city: null, state: null, country: null }
    );

    expect(normalized.voucher.id).toBe(9001);
    expect(normalized.voucherNumber).toBe("GC-POS-9001");
    expect(normalized.grandTotal).toBe("24.70");
    expect(normalized.items).toEqual([
      expect.objectContaining({
        stockItemId: 101,
        stockItemName: "Coffee",
        stockItemCode: "COF-1",
        quantity: "2",
        rate: "12.35",
        amount: "24.70",
      }),
    ]);
    expect(normalized.phase6).toEqual({
      replayed: true,
      cogsUsd: null,
      grossProfitUsd: null,
      specialLocationDeductionUsd: "10.00",
    });
  });

  it("refuses to submit a sale while Golden Coast accounting is blocked, naming the first blocker", () => {
    const toast = vi.fn();
    const mutate = vi.fn();
    const checkout = usePosCheckout({
      rows: [{ id: "1", itemName: "Coffee", stockItemId: 101, quantity: 2, rate: 12, rateUSD: 12, amount: 24 }],
      isCreditSale: false,
      paymentAccountType: "cash",
      paymentAccountId: 44,
      selectedCustomerId: "",
      notes: "",
      saleDate: "2026-09-05",
      activeCurrency: "USD",
      exchangeRate: 1,
      dailyExchangeRate: 1,
      activeLocation: { id: 27, name: "Main", code: "MAIN", city: null, state: null, country: null },
      isSpCompany: true,
      isGoldenCoastPhase6: true,
      goldenCoastReadinessLoading: false,
      goldenCoastReadinessBlocked: true,
      goldenCoastReadinessBlockers: ["Inventory account is not mapped"],
      saveMutation: { mutate },
      toast,
    } as never);

    checkout.handleSaveSale();
    expect(mutate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Golden Coast POS unavailable", description: "Inventory account is not mapped" })
    );
  });

  it("explains the block in terms of current inventory cost, with no cutover steps", () => {
    render(React.createElement(GoldenCoastPosReadinessAlert, { blockers: ["Inventory account is not mapped"] }));
    const alert = screen.getByTestId("golden-coast-pos-readiness-alert");
    expect(alert.textContent).toMatch(/current inventory cost/);
    expect(alert.textContent).toMatch(/Inventory account is not mapped/);
    expect(alert.textContent).not.toMatch(/cutover|FIFO bridge/i);
  });
});
