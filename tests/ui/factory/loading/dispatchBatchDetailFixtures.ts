/**
 * Dispatch batch DB-0003 for Lusaka Traders: a loading ride #1 (2 bales) and a
 * dispatched ride #2 (1 bale), its invoice preview and one audited scan.
 */
import type { AuditScan, BatchDetail, InvoicePreview } from "@/pages/factory/factorydispatchbatchdetail/types";

export const BATCH = "/api/factory/dispatch-batches/3";
type Ride = BatchDetail["rides"][number];

function ride(overrides: Partial<Ride>): Ride {
  return {
    id: 5,
    rideNumber: 1,
    truckPlate: "ABZ 1234",
    driverName: "Mwila",
    destination: null,
    notes: null,
    status: "LOADING",
    loadedAt: null,
    dispatchedAt: null,
    reopenedAt: null,
    reopenReason: null,
    createdBy: "loader",
    createdAt: "2026-12-01T08:00:00Z",
    baleCount: "2",
    totalWeightKg: "100.25",
    totalAmount: "95.5",
    ...overrides,
  };
}

export function detail(status = "LOADING", overrides: Partial<BatchDetail> = {}): BatchDetail {
  return {
    batch: {
      id: 3,
      batchNumber: "DB-0003",
      batchDate: "2026-12-01",
      status,
      currency: "USD",
      priceMode: "PER_KG",
      destination: "Ndola",
      notes: "Rush order",
      customerId: 8,
      proformaId: 9,
      finalOrderId: null,
    },
    customerName: "Lusaka Traders",
    proforma: { id: 9, name: "PF-9 Lusaka", status: "ACTIVE" },
    proformaLines: [
      { id: 1, articleCode: "SHIRT-A", productName: "Mixed shirts", quantity: 2, pricePerBale: "40" },
      { id: 2, articleCode: "KIDS", productName: "Kids wear", quantity: 3, pricePerBale: "30" },
    ],
    rides: [
      ride({}),
      ride({
        id: 6,
        rideNumber: 2,
        truckPlate: null,
        driverName: null,
        status: "DISPATCHED",
        baleCount: 1,
        totalWeightKg: "49.5",
        totalAmount: "40",
      }),
    ],
    articleTotals: [
      {
        articleCode: "SHIRT-A",
        productName: "Mixed shirts",
        scannedQty: "3",
        scannedWeightKg: "149.75",
        scannedAmount: "135.5",
      },
    ],
    finalInvoice: null,
    ...overrides,
  };
}

export const preview: InvoicePreview = {
  batch: null,
  customer: null,
  proforma: null,
  proformaProgress: [
    {
      articleCode: "SHIRT-A",
      productName: "Mixed shirts",
      proformaQty: 2,
      proformaPrice: "40",
      scannedQty: 3,
      remaining: -1,
      totalAmount: "135.5",
    },
  ],
  rides: [],
  articleLines: [
    { articleCode: "SHIRT-A", productName: "Mixed shirts", qty: 3, totalWeightKg: "149.75", totalAmount: "135.5" },
  ],
  totals: { totalBales: 3, totalWeightKg: "149.75", grandTotal: "135.5" },
  loadingRides: 0,
  dispatchedRides: 2,
  canGenerate: true,
  blockers: [],
};

export const scans: AuditScan[] = [
  {
    id: 1,
    truckRideId: 5,
    rideNumber: 1,
    baleId: 101,
    baleReference: "BL-0001",
    articleCode: "SHIRT-A",
    productName: "Mixed shirts",
    weightKg: "50.125",
    priceUsed: "40",
    amount: "40",
    scannedBy: "loader",
    scannedAt: "2026-12-01T08:00:00Z",
    removedAt: null,
    removalReason: null,
  },
];
