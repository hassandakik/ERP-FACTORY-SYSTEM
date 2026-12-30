/** Paths the stock transfer screens read, key and write, beyond the lists in `API.stockTransfers` (one place, so keys match URLs). */
export const STOCK_TRANSFER_PATHS = {
  locationInventory: (locationId: number | string) => `/api/locations/${locationId}/inventory`,
  monthlySummary: (locationId: number, stockItemId: number) =>
    `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-summary`,
  monthlyDetail: (locationId: number, stockItemId: number) =>
    `/api/locations/${locationId}/stock-items/${stockItemId}/monthly-detail`,
  ofVoucher: (voucherId: number | string) => `/api/stock-transfers?voucherId=${voucherId}`,
  /** The same transfer with its charges, for the charged order screens. */
  ofVoucherWithCharges: (voucherId: number) => `/api/stock-transfers?voucherId=${voucherId}&chargeDetails=1`,
  draftRevisions: (transferId: number) => `/api/stock-transfers/${transferId}/draft-revisions`,
  revisions: (transferId: number | string | null) => `/api/stock-transfers/${transferId}/revisions`,
  revisionsOfVoucher: (voucherId: number | string | null | undefined) =>
    `/api/stock-transfers/by-voucher/${voucherId}/revisions`,
  approveRevision: (revisionId: number) => `/api/stock-transfer-revisions/${revisionId}/approve`,
  finalizeVoucher: (voucherId: number | string | null | undefined) => `/api/vouchers/${voucherId}/finalize`,
  parseImport: "/api/stock-transfer-import/parse-multi-source",
  validateImport: "/api/stock-transfer-import/validate-multi-source",
  importTemplate: "/api/stock-transfer-import/template-multi-source",
} as const;
