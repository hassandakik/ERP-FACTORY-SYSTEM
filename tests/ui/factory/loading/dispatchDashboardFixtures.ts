/** The order-overview, readiness and history answers behind the dispatch dashboard of loading #42. */
import type {
  HistoryPage,
  Overview,
  ReleaseGate,
} from "@/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes";
import { LIST_URL, ORDER_ID } from "./loadingDispatchFixtures";

export const OVERVIEW = `${LIST_URL}/order-overview`;
export const READINESS = `${LIST_URL}/release-readiness`;
export const HISTORY = `${OVERVIEW}/history`;

const trip = (overrides: Partial<Overview["trips"][number]>): Overview["trips"][number] => ({
  id: "7",
  dispatchNumber: 1,
  status: "CLOSED",
  notes: null,
  closedAt: "2026-11-02T12:00:00.000Z",
  scannedBales: 2,
  scannedWeightKg: "100.000",
  financialStatus: "POSTED",
  postingRevision: 1,
  postingId: "31",
  goodsSubtotal: "1250.00",
  billableCharges: "300.00",
  discounts: "50.00",
  customerTotal: "1500.00",
  postedAt: "2026-11-02T13:00:00.000Z",
  exportedAt: "2026-11-02T14:00:00.000Z",
  poNumber: "PO-88",
  erpContainerNumber: "MSCU1234567",
  supplierCode: "SUP-1",
  erpImportStatus: "NOT_TRACKED_MANUAL",
  ...overrides,
});

const charge = (overrides: Partial<Overview["charges"][number]>): Overview["charges"][number] => ({
  id: "11",
  dispatchId: "7",
  dispatchNumber: 1,
  name: "Freight",
  kind: "BILLABLE",
  amount: "300.00",
  accountCode: "4100",
  accountName: "Freight income",
  offsetAccountCode: null,
  postedVoucherId: "71",
  status: "POSTED",
  ...overrides,
});

export function overview(overrides: Partial<Overview> = {}, summary: Partial<Overview["summary"]> = {}): Overview {
  return {
    generatedAt: "2026-11-03T08:00:00.000Z",
    schemaReady: true,
    companyId: 1,
    order: {
      id: ORDER_ID,
      status: "LOADING",
      containerNumber: "MSCU1234567",
      customerName: "Lusaka Traders",
      invoiceNumber: null,
      grandTotal: "0",
      deleted: false,
    },
    summary: {
      tripCount: 2,
      closedTrips: 1,
      openTrips: 1,
      originalLoadingBales: 3,
      scannedBales: 2,
      uniqueScannedBales: 2,
      unshippedBales: 1,
      unexpectedScannedBales: 0,
      goodsSubtotal: "1250.00",
      billableCharges: "300.00",
      discounts: "50.00",
      tripCustomerTotal: "1500.00",
      originalOrderCharges: "40.00",
      invoiceTotal: null,
      internalExpenses: "75.00",
      generatedPoFiles: 1,
      signed: false,
      finalized: false,
      invoiceConsistent: true,
      ...summary,
    },
    invoice: null,
    notices: [],
    trips: [
      trip({}),
      trip({
        id: "8",
        dispatchNumber: 2,
        status: "OPEN",
        closedAt: null,
        scannedBales: 0,
        scannedWeightKg: "0",
        financialStatus: "NOT_POSTED",
        postingId: null,
        goodsSubtotal: null,
        billableCharges: null,
        discounts: null,
        customerTotal: null,
        postedAt: null,
        exportedAt: null,
        poNumber: null,
        erpContainerNumber: null,
        supplierCode: null,
        erpImportStatus: "NOT_EXPORTED",
      }),
    ],
    charges: [
      charge({}),
      charge({
        id: "12",
        name: "Loyalty",
        kind: "DISCOUNT",
        amount: "50.00",
        accountName: null,
        postedVoucherId: null,
        status: "DRAFT",
      }),
      charge({
        id: "13",
        dispatchId: null,
        dispatchNumber: null,
        name: "Port fee",
        kind: "ORDER",
        amount: "40.00",
        accountCode: null,
        accountName: null,
        offsetAccountCode: "2100",
        postedVoucherId: null,
        status: "UNLINKED",
      }),
    ],
    ...overrides,
  };
}

export function readiness(overrides: Partial<ReleaseGate> = {}): ReleaseGate {
  const ready = { ready: true, missing: [], checkedAt: "2026-11-03T08:00:00.000Z" };
  return { reconciliation: ready, invoice: ready, integrity: null, ...overrides };
}

export const PHYSICAL_EVENT: HistoryPage["entries"][number] = {
  source: "PHYSICAL",
  id: "1",
  dispatchId: "7",
  eventType: "BALE_SCAN_REMOVED",
  actorUsername: "loader",
  createdAt: "2026-11-02T09:00:00.000Z",
  reason: "Wrong truck",
  details: { baleReference: "BL-0001" },
};
export const CLOSURE_EVENT: HistoryPage["entries"][number] = {
  source: "CLOSURE",
  id: "91",
  dispatchId: null,
  eventType: "ORDER_DISPATCH_RECONCILIATION_APPROVED",
  actorUsername: "supervisor",
  createdAt: "2026-11-02T12:00:00.000Z",
  reason: null,
  details: { revision: 1 },
};

export function historyPage(entries: HistoryPage["entries"], nextCursor: string | null = null): HistoryPage {
  return { entries, nextCursor, hasMore: nextCursor !== null, financialSchemaInstalled: true };
}
