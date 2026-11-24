// Extracted from ./stockReceiptsSyncPurchaseOrderGitTx.ts
import type Decimal from "decimal.js";

export interface PurchaseOrderCost {
  purchaseOrderId: number;
  voucherDate: string | null;
  /** What the PO voucher debited to Purchases. */
  purchases: Decimal;
}

export interface OffloadRow {
  id: number;
  location_id: number | null;
  offload_date: string | null;
  total_bales: string;
}

export interface ExistingStockIn {
  id: number;
  voucher_number: string;
  voucher_date: string;
  lines: string[];
}
