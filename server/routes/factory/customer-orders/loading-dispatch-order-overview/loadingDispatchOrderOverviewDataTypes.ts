// Extracted from ./loadingDispatchOrderOverviewData.ts
export interface FactoryDispatchOrderOverview {
  generatedAt: string;
  schemaReady: boolean;
  companyId: number;
  order: {
    id: number;
    status: string;
    containerNumber: string | null;
    customerName: string | null;
    invoiceNumber: string | null;
    grandTotal: string;
    deleted: boolean;
  };
  summary: {
    tripCount: number;
    closedTrips: number;
    openTrips: number;
    originalLoadingBales: number;
    scannedBales: number;
    uniqueScannedBales: number;
    unshippedBales: number;
    unexpectedScannedBales: number;
    goodsSubtotal: string | null;
    billableCharges: string | null;
    discounts: string | null;
    tripCustomerTotal: string | null;
    originalOrderCharges: string | null;
    invoiceTotal: string | null;
    internalExpenses: string | null;
    generatedPoFiles: number;
    signed: boolean;
    finalized: boolean;
    invoiceConsistent: boolean;
  };
  invoice: {
    status: string;
    invoiceNumber: string | null;
    signedAt: string | null;
    signedBy: string | null;
    finalizedAt: string | null;
    includedPostingIds: string[];
    finalizationVoucherIds: string[];
  } | null;
  trips: Array<{
    id: string;
    dispatchNumber: number;
    status: string;
    notes: string | null;
    closedAt: string | null;
    scannedBales: number;
    scannedWeightKg: string;
    financialStatus: string;
    postingRevision: number;
    postingId: string | null;
    goodsSubtotal: string | null;
    billableCharges: string | null;
    discounts: string | null;
    customerTotal: string | null;
    postedAt: string | null;
    exportedAt: string | null;
    poNumber: string | null;
    erpContainerNumber: string | null;
    supplierCode: string | null;
    erpImportStatus: "NOT_TRACKED_MANUAL" | "NOT_EXPORTED";
  }>;
  charges: Array<{
    id: string;
    dispatchId: string | null;
    dispatchNumber: number | null;
    name: string;
    kind: "BILLABLE" | "DISCOUNT" | "INTERNAL" | "ORDER";
    amount: string;
    accountCode: string | null;
    accountName: string | null;
    offsetAccountCode: string | null;
    postedVoucherId: string | null;
    status: "POSTED" | "DRAFT" | "UNLINKED";
  }>;
  notices: string[];
}
