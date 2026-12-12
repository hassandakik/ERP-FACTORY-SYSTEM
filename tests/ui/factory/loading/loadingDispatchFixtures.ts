/**
 * Shared data for the Loading Dispatch screens (/factory/sales/loading/dispatch/:orderId[/:dispatchId]):
 * one container loading (#42) with three loaded bales and two truck trips.
 */
import type { DispatchList, DispatchTrip, LoadingOrder } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import type { DispatchScan, ScanHistoryResponse } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerStateHelpers";

export const ORDER_ID = 42;
export const TRIP_ID = 7;
export const LIST_URL = `/api/factory/customer-orders/${ORDER_ID}/loading-dispatches`;
export const ORDER_URL = `/api/factory/customer-orders/${ORDER_ID}`;
export const TRIP_URL = `${LIST_URL}/${TRIP_ID}`;

export const loadingOrder: LoadingOrder = {
  id: ORDER_ID,
  status: "LOADING",
  customerName: "Lusaka Traders",
  containerNumber: "MSCU1234567",
  bales: [
    { id: 1, baleId: 101, weight: "50.5" },
    { id: 2, baleId: 102, weight: "49.5" },
    { id: 3, baleId: 103, weight: "60.25" },
  ],
};

export function buildTrip(overrides: Partial<DispatchTrip> = {}): DispatchTrip {
  return {
    id: TRIP_ID,
    orderId: ORDER_ID,
    dispatchNumber: 1,
    status: "OPEN",
    containerNumberSnapshot: null,
    truckPlate: "ABZ 1234",
    driverName: null,
    destination: null,
    notes: null,
    createdAt: "2026-11-02T08:30:00.000Z",
    createdByUsername: "loader",
    scannedBales: 1,
    scannedWeightKg: "50.5",
    ...overrides,
  };
}

export const openTrip = buildTrip();
export const closedTrip = buildTrip({
  id: 8,
  dispatchNumber: 2,
  status: "CLOSED",
  truckPlate: null,
  notes: "Second truck",
  createdByUsername: "",
  scannedBales: 1,
  scannedWeightKg: "49.5",
});

export function dispatchList(dispatches: DispatchTrip[] = [openTrip, closedTrip]): DispatchList {
  return { orderId: ORDER_ID, containerNumber: "MSCU1234567", dispatches };
}

export function buildScan(overrides: Partial<DispatchScan> = {}): DispatchScan {
  return {
    id: 501,
    dispatchId: TRIP_ID,
    orderId: ORDER_ID,
    baleId: 101,
    baleReference: "BL-0001",
    articleCode: "SHIRT-A",
    productName: "Mixed shirts",
    weightKg: "50.5",
    scannedByUsername: "loader",
    scannedAt: "2026-11-02T09:00:00.000Z",
    removedAt: null,
    stillInLoading: true,
    ...overrides,
  };
}

export function scanHistory(scans: DispatchScan[] = [buildScan()]): ScanHistoryResponse {
  const active = scans.filter((scan) => !scan.removedAt);
  return {
    orderId: ORDER_ID,
    dispatchId: TRIP_ID,
    status: "OPEN",
    activeCount: active.length,
    activeWeightKg: active.reduce((sum, scan) => sum + Number(scan.weightKg), 0),
    scans,
  };
}

export const emptyLifecycle = {
  trip: { id: TRIP_ID, status: "OPEN", dispatchNumber: 1, closedAt: null, reopenedAt: null },
  closures: [],
  events: [],
  eventsLimitedTo: 100,
};

export const closure = {
  id: 91,
  revision: 1,
  summary: {
    expectedBales: 2,
    verifiedBales: 1,
    missingBales: 1,
    unexpectedBales: 0,
    crossTripMisplacedBales: 0,
    duplicateBales: 0,
    verifiedWeightKg: 50.5,
    expectedWeightKg: 100,
    weightDifferenceKg: -49.5,
  },
  issues: [],
  approvedWithDiscrepancies: true,
  discrepancyReason: "One bale stayed at the dock",
  closedByUsername: "supervisor",
  closedAt: "2026-11-02T12:00:00.000Z",
  reopenedAt: "2026-11-02T13:00:00.000Z",
  reopenedByUsername: "admin",
  reopenReason: "Wrong truck plate",
};

export function closePreview(overrides: Record<string, unknown> = {}) {
  return {
    dispatchId: TRIP_ID,
    dispatchNumber: 1,
    status: "OPEN",
    fingerprint: "fp-close-1",
    issues: [],
    needsApproval: false,
    canCloseClean: true,
    hasAnyScans: true,
    summary: { ...closure.summary, verifiedWeightKg: 50.5, unexpectedBales: 0 },
    ...overrides,
  };
}

export function financialPreview(overrides: Record<string, unknown> = {}) {
  return {
    status: "DRAFT",
    currency: "USD",
    revision: 1,
    source: {
      sourceFingerprint: "src-fp",
      baleCount: 2,
      totalWeightKg: "100.000",
      goodsSubtotal: "1250.00",
      closureRevision: 1,
      bales: [],
    },
    sourceError: null,
    totals: {
      goodsSubtotal: "1250.00",
      billableChargesTotal: "300.00",
      discountTotal: "50.00",
      internalExpenseTotal: "75.00",
      customerTotal: "1500.00",
      chargeCount: 2,
    },
    charges: [
      {
        id: 11,
        name: "Freight",
        kind: "BILLABLE",
        amount: "300.00",
        currency: "USD",
        ledgerAccountId: 401,
        offsetLedgerAccountId: null,
        erpChargeType: null,
        notes: "Lusaka to Ndola",
        revision: 1,
        lockedAt: null,
      },
      {
        id: 12,
        name: "Loader tips",
        kind: "INTERNAL",
        amount: "75.00",
        currency: "USD",
        ledgerAccountId: 402,
        offsetLedgerAccountId: 403,
        erpChargeType: null,
        notes: null,
        revision: 1,
        lockedAt: "2026-11-02T12:00:00.000Z",
      },
    ],
    chargeFingerprint: "charge-fp",
    accounts: [
      { id: 401, code: "4100", name: "Freight income", accountType: "Income" },
      { id: 402, code: "5100", name: "Loading expense", accountType: "Expense" },
      { id: 403, code: "2100", name: "Accrued payables", accountType: "Liability" },
    ],
    canEdit: true,
    postingEnabled: true,
    postingNotice: "",
    ...overrides,
  };
}
