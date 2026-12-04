/**
 * Invoice INV-0015 for the invoice loading scanner: 4 bales on two lines
 * (SHIRT-A ×3, JEANS ×1), 2 already loaded — BL-4 by completed session #20 and
 * BL-1 by open session #21 — so 2 SHIRT-A bales remain.
 */
import type {
  CurrentSessionBale,
  InvoiceBale,
  LoadingSummaryResponse,
  SessionSummary,
} from "@/pages/factory/factoryinvoiceloadingscan/types";

export const SUMMARY = "/api/factory/invoices/15/loading-summary";
export const SESSIONS = "/api/factory/invoice-loading-sessions";

function session(overrides: Partial<SessionSummary>): SessionSummary {
  return {
    id: 20,
    status: "COMPLETED",
    truckNo: "ABZ 1234",
    driverName: "Mwila",
    notes: null,
    startedAt: "2026-12-01T08:00:00Z",
    completedAt: "2026-12-01T10:00:00Z",
    cancelledAt: null,
    createdByName: "loader",
    totalBales: 1,
    ...overrides,
  };
}

function bale(id: number, overrides: Partial<InvoiceBale>): InvoiceBale {
  return {
    baleId: 100 + id,
    baleReference: `BL-${id}`,
    articleCode: "SHIRT-A",
    productName: "Mixed shirts",
    weightKg: "50.5",
    loaded: false,
    loadedSessionId: null,
    loadedAt: null,
    ...overrides,
  };
}

export const completedSession = session({});
export const openSession = session({ id: 21, status: "OPEN", truckNo: null, driverName: null, completedAt: null });

export const activeBale: CurrentSessionBale = {
  id: 900,
  sessionId: 21,
  baleId: 101,
  baleReference: "BL-1",
  articleCode: "SHIRT-A",
  productName: "Mixed shirts",
  weightKg: "50.5",
  scannedAt: "2026-12-02T08:00:00Z",
  scannedByName: "loader",
};

export function loadingSummary(overrides: Partial<LoadingSummaryResponse> = {}): LoadingSummaryResponse {
  return {
    invoice: {
      id: 15,
      customerId: 8,
      invoiceNumber: "INV-0015",
      orderDate: "2026-11-30",
      status: "FINALIZED",
      totalQtyBales: 4,
      grandTotal: "400",
      containerNumber: null,
      customerName: "Lusaka Traders",
      customerCode: "LT",
    },
    lines: [
      {
        lineId: 1,
        articleCode: "SHIRT-A",
        productName: "Mixed shirts",
        invoiceQty: 3,
        invoiceWeight: 151.5,
        alreadyLoaded: 1,
        currentSessionLoaded: 1,
        remaining: 2,
        pricePerBale: "100",
      },
      {
        lineId: 2,
        articleCode: "JEANS",
        productName: "Denim",
        invoiceQty: 1,
        invoiceWeight: 45,
        alreadyLoaded: 1,
        currentSessionLoaded: 0,
        remaining: 0,
        pricePerBale: "100",
      },
    ],
    totals: { invoiceBales: 4, alreadyLoaded: 2, remaining: 2 },
    sessions: [completedSession, openSession],
    invoiceBales: [
      bale(1, { loaded: true, loadedSessionId: 21 }),
      bale(2, {}),
      bale(3, {}),
      bale(4, { articleCode: "JEANS", productName: "Denim", weightKg: "45", loaded: true, loadedSessionId: 20 }),
    ],
    currentSessionBales: [activeBale],
    ...overrides,
  };
}

/** The same invoice with no session open: only completed session #20. */
export function withoutOpenSession(overrides: Partial<LoadingSummaryResponse> = {}): LoadingSummaryResponse {
  return loadingSummary({ sessions: [completedSession], currentSessionBales: [], ...overrides });
}
