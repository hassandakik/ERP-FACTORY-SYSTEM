import { type CashAccount } from "./intercompanyVoucherFields";
export const PREVIEW = "/api/intercompany-container-trading/payments/voucher-preview";
// A read-only matching check must never hold an ordinary receipt hostage for five minutes.
export const PREVIEW_TIMEOUT_MS = 12_000;
type PurchaseOrder = { tradeId: number; version: number; containerNumber: string; unpaid: string };
type VoucherMirrorMatch = {
  relationshipId: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  role: "source-receipt" | "destination-payment";
};
export type Preview =
  | { matched: false; localReceiptId?: number }
  | {
      matched: true;
      match: VoucherMirrorMatch;
      counterpartCashAccounts: CashAccount[];
      purchaseOrders: PurchaseOrder[];
      creditTotal: Array<{ paymentId: number; available: string }>;
    };
export type IntercompanyVoucherMirror = {
  counterpartCashAccount: { type: "cash" | "bank"; id: number };
  transferReference: string;
  confirmationEvidence: string;
  reason: string;
  confirmedBoth: true;
  allocations: Array<{ tradeId: number; expectedVersion: number; amount: string }>;
};

export function getShouldCheck(
  enabled: boolean,
  localSupplierVoucher: boolean,
  companyId: number,
  paymentAccountId: number,
  accountKeys: {
    accountType: "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "customer" | "factorySupplier";
    accountId: number;
  }[]
) {
  return (
    enabled &&
    !localSupplierVoucher &&
    companyId > 0 &&
    paymentAccountId > 0 &&
    accountKeys.some((row) => row.accountId > 0 && ["ledger", "supplier"].includes(row.accountType))
  );
}
