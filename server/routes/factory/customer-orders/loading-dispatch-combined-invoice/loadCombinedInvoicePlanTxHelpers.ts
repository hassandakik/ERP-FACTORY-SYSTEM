// Extracted from ./loadCombinedInvoicePlanTx.ts
import { MoneyDecimal } from "../../../../lib/money";
import { type OrderReconciliationScope } from "../loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationData";
import { OrderReconciliationError } from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel";

export const money = (v: unknown) => new MoneyDecimal(String(v ?? "0"));

export const moneyText = (v: unknown) => {
  const text = String(v ?? "");
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(text)) {
    raise("COMBINED_INVOICE_INVALID_AMOUNT", "Financial source has an invalid two-decimal amount");
  }
  return money(text).toFixed(2);
};

export const raise = (code: string, message: string, status = 409): never => {
  throw new OrderReconciliationError(code, message, status);
};

export const costText = (v: unknown) => {
  const raw = String(v ?? "");
  // Factory bale costs are NUMERIC(20,7): sum full precision, round once
  // for the final COGS voucher, matching existing Factory inventory accounting.
  if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,7})?$/.test(raw)) {
    raise("COMBINED_INVOICE_COST_INVALID", "A shipped bale has an invalid 7-decimal cost");
  }
  return new MoneyDecimal(raw);
};

export const numberId = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1)
    raise("COMBINED_INVOICE_INVALID_ID", "Invoice source has an invalid record ID");
  return n;
};

export interface PostedBale {
  baleId: number;
  articleCode: string;
  productName: string;
  weightKg: string;
  lineTotal: string;
}

export interface OriginalCharge {
  id: number;
  name: string;
  chargeType: string;
  amount: string;
  ledgerAccountId: number | null;
  voucherId: number | null;
  alreadyPosted: boolean;
}

export interface CombinedInvoiceScope extends OrderReconciliationScope {
  reason: string;
  postingDate: string;
}

export interface CombinedInvoicePlan {
  fingerprint: string;
  ready: boolean;
  blockingReasons: string[];
  tripCount: number;
  postingIds: string[];
  goodsSubtotal: string;
  tripBillableCharges: string;
  tripDiscounts: string;
  tripCustomerTotal: string;
  originalOrderCharges: string;
  finalInvoiceTotal: string;
  physicalBales: number;
  totalCost: string;
  postCOGS: boolean;
  originalCharges: OriginalCharge[];
  trips: Array<{ dispatchId: string; dispatchNumber: number; customerTotal: string; postedBales: number }>;
}

export interface LoadedPlan {
  plan: CombinedInvoicePlan;
  bales: PostedBale[];
  customerId: number;
}

export const sameIds = (a: string[], b: string[]) =>
  JSON.stringify(a.map(String).sort()) === JSON.stringify(b.map(String).sort());
