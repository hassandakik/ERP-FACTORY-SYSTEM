import { Button } from "@/components/ui/button";
import { type CashAccount } from "./intercompanyVoucherFields";
import { VouchersMessage } from "@/i18n/catalog/vouchers";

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

export function supplierTransferEligibility(
  accountKeys: Array<{ accountType: string; accountId: number }>,
  allowLocalSupplierVouchers: boolean | undefined,
  paymentAccountType: string,
  enabled: boolean,
  voucherType: "Payment" | "Receipt"
) {
  const selectedKeys = accountKeys.filter((row) => row.accountId > 0);
  const localSupplierEligible =
    !!allowLocalSupplierVouchers &&
    selectedKeys.some((row) => row.accountType === "supplier") &&
    selectedKeys.every((row) => ["supplier", "ledger"].includes(row.accountType)) &&
    ["ledger", "bank"].includes(paymentAccountType);
  // Only a single supplier line can represent an actual paired cash transfer.
  // Mixed supplier/expense vouchers always use the ordinary local posting path.
  const canChoosePairedTransfer =
    enabled && voucherType === "Payment" && localSupplierEligible && selectedKeys.length === 1;
  return { localSupplierEligible, canChoosePairedTransfer };
}

export function renderLocalSupplierChoice(
  localSupplierEligible: boolean,
  localSupplierVoucher: boolean,
  canChoosePairedTransfer: boolean,
  setPairSupplierTransfer: React.Dispatch<React.SetStateAction<boolean>>
) {
  return localSupplierEligible ? (
    <div
      className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"
      data-testid="erp-supplier-voucher-scope"
    >
      <span>
        {localSupplierVoucher ? (
          <VouchersMessage k="vouchers.localSupplierVoucherPosts" />
        ) : (
          <VouchersMessage k="vouchers.pairedTransferUseOnly" />
        )}
      </span>
      {canChoosePairedTransfer && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setPairSupplierTransfer((current) => !current)}
        >
          {localSupplierVoucher ? (
            <VouchersMessage k="vouchers.recordPairedTransferInstead" />
          ) : (
            <VouchersMessage k="vouchers.useLocalSupplierVoucher" />
          )}
        </Button>
      )}
    </div>
  ) : null;
}

export function shouldCheckVoucherMatch(
  enabled: boolean,
  localSupplierVoucher: boolean,
  companyId: number,
  paymentAccountId: number,
  accountKeys: Array<{ accountId: number; accountType: string }>
) {
  return (
    enabled &&
    !localSupplierVoucher &&
    companyId > 0 &&
    paymentAccountId > 0 &&
    accountKeys.some((row) => row.accountId > 0 && ["ledger", "supplier"].includes(row.accountType))
  );
}
