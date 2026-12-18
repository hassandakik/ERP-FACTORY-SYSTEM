import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { intercompanyVoucherText } from "@/i18n/intercompanyVoucherTranslations";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type VoucherFormData } from "./voucherTypes";
import IntercompanyVoucherHistory from "./IntercompanyVoucherHistory";
import { type CashAccount, renderNormalIntercompanyVoucherDiv } from "./intercompanyVoucherFields";

const PREVIEW = "/api/intercompany-container-trading/payments/voucher-preview";
// A read-only matching check must never hold an ordinary receipt hostage for five minutes.
const PREVIEW_TIMEOUT_MS = 12_000;
type PurchaseOrder = { tradeId: number; version: number; containerNumber: string; unpaid: string };
type VoucherMirrorMatch = {
  relationshipId: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  role: "source-receipt" | "destination-payment";
};
type Preview =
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

export function useNormalIntercompanyVoucher(options: {
  companyId: number;
  enabled: boolean;
  propertiesReceipt?: boolean;
  allowPairedReceipt?: boolean;
  allowLocalSupplierVouchers?: boolean;
  voucherType: "Payment" | "Receipt";
  paymentAccountType: string;
  paymentAccountId: number;
  entries: VoucherFormData["entries"];
}) {
  const { companyId, voucherType, paymentAccountType, paymentAccountId, entries, enabled } = options;
  const copy = intercompanyVoucherText(useApplicationLanguageCode());
  const [counterpart, setCounterpart] = useState("");
  const [reference, setReference] = useState("");
  const [evidence, setEvidence] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [allocations, setAllocations] = useState<Record<number, string>>({});
  const [pairSupplierTransfer, setPairSupplierTransfer] = useState(false);
  useEffect(() => setPairSupplierTransfer(false), [companyId, voucherType]);
  // React Hook Form may mutate an existing entries array when a mobile row
  // is filled. Recompute account values so the preview never uses stale IDs.
  const accountKeys = entries.map((row) => ({ accountType: row.accountType, accountId: row.accountId }));
  const signature = JSON.stringify(accountKeys);
  const { localSupplierEligible, canChoosePairedTransfer } = supplierTransferEligibility(
    accountKeys,
    options.allowLocalSupplierVouchers,
    paymentAccountType,
    enabled,
    voucherType
  );
  useEffect(() => setPairSupplierTransfer(false), [signature, paymentAccountType, paymentAccountId]);
  const localSupplierVoucher = localSupplierEligible && !(canChoosePairedTransfer && pairSupplierTransfer);
  const shouldCheck = shouldCheckVoucherMatch(enabled, localSupplierVoucher, companyId, paymentAccountId, accountKeys);
  const receiptKey = JSON.stringify([companyId, voucherType, paymentAccountType, paymentAccountId, signature]);
  const [pairedKey, setPairedKey] = useState("");
  useEffect(() => setPairedKey(""), [receiptKey, enabled]);
  const paired = options.allowPairedReceipt && pairedKey === receiptKey;
  const localPreview = !!options.propertiesReceipt && !paired;
  const previewQuery = useQuery<Preview>({
    queryKey: [PREVIEW, companyId, voucherType, paymentAccountType, paymentAccountId, signature, localPreview],
    enabled: shouldCheck,
    retry: false,
    queryFn: async () => {
      const response = await apiRequestPrivileged(
        "POST",
        PREVIEW,
        {
          voucherType,
          paymentAccountType,
          paymentAccountId,
          ...(localPreview ? { propertiesReceiptOnly: true } : {}),
          entries: accountKeys.filter((row) => row.accountId > 0),
        },
        PREVIEW_TIMEOUT_MS
      );
      return (await response.json()) as Preview;
    },
    // A verified match is rechecked on posting by the server; avoid needless UI refetch churn.
    staleTime: 15_000,
  });
  const localReceiptId =
    localPreview && shouldCheck && previewQuery.data?.matched === false ? previewQuery.data.localReceiptId : undefined;
  const match = previewQuery.data?.matched ? previewQuery.data : null;
  const pairKey = match?.match.relationshipId ?? null;
  useEffect(() => {
    setCounterpart("");
    setReference("");
    setEvidence("");
    setReason("");
    setConfirmed(false);
    setAllocations({});
  }, [companyId, voucherType, pairKey]);

  const optionsForOtherCompany = match?.counterpartCashAccounts ?? [];
  const defaultCounterpart =
    optionsForOtherCompany.length === 1 ? `${optionsForOtherCompany[0].type}:${optionsForOtherCompany[0].id}` : "";
  const selection = counterpart || defaultCounterpart;
  const selectedCash = optionsForOtherCompany.find((row) => `${row.type}:${row.id}` === selection);
  const allocationRows = (match?.purchaseOrders ?? []).flatMap((po) => {
    const amount = allocations[po.tradeId]?.trim();
    return amount ? [{ tradeId: po.tradeId, expectedVersion: po.version, amount }] : [];
  });

  const buildMirror = (): IntercompanyVoucherMirror | undefined => {
    if (!enabled || localSupplierVoucher) return undefined;
    if (shouldCheck && previewQuery.isError) {
      // Preserve the server's actual reason (for example missing finance access).
      throw new Error(previewQuery.error.message || copy.linkedCheckFailed);
    }
    if (shouldCheck && (!previewQuery.data || previewQuery.isFetching)) {
      throw new Error(copy.linkedChecking);
    }
    if (!match) {
      if (localSupplierEligible && pairSupplierTransfer)
        throw new Error("No paired relationship was found. Use local supplier voucher instead.");
      return undefined;
    }
    if (!selectedCash || !reference.trim() || !evidence.trim() || !confirmed) {
      throw new Error(
        "Choose the linked company's bank/cash account, add actual transfer proof and confirm both movements."
      );
    }
    if (reference.trim().length < 5 || evidence.trim().length < 8) {
      throw new Error("The transfer reference must have 5+ characters and the proof must have 8+ characters.");
    }
    if (reason.trim().length < 3) throw new Error("Enter a short transfer reason.");
    return {
      counterpartCashAccount: { type: selectedCash.type, id: selectedCash.id },
      transferReference: reference.trim(),
      confirmationEvidence: evidence.trim(),
      reason: reason.trim(),
      confirmedBoth: true,
      allocations: allocationRows,
    };
  };

  const Details = () => {
    if (!enabled || !shouldCheck) return null;
    if (previewQuery.isPending || previewQuery.isFetching) {
      // Most receipts only involve local ledger accounts. Avoid displaying a
      // misleading intercompany warning while checking an unrelated account.
      return (
        <span className="sr-only" role="status">
          {copy.linkedChecking}
        </span>
      );
    }
    if (previewQuery.isError) {
      // Do not fail open: submitting while the classification is unavailable
      // remains blocked by buildMirror() and by the server's write guard.
      return (
        <div role="alert" className="space-y-2 text-sm text-destructive" data-testid="ic-normal-error">
          <p>{copy.linkedCheckFailed}</p>
          <p className="text-xs">{previewQuery.error.message}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void previewQuery.refetch()}>
            {copy.linkedCheckRetry}
          </Button>
        </div>
      );
    }
    if (!match) return null;
    return (
      <div className="space-y-3 rounded-lg border p-4" data-testid="normal-voucher-intercompany">
        <div className="space-y-1">
          <h3 className="font-semibold">{copy.linkedDetected}</h3>
          <p className="text-sm text-muted-foreground">
            {voucherType === "Payment" ? copy.linkedPaymentInfo : copy.linkedReceiptInfo}
          </p>
        </div>
        {renderNormalIntercompanyVoucherDiv({
          copy,
          selection,
          setCounterpart,
          optionsForOtherCompany,
          reference,
          setReference,
          evidence,
          setEvidence,
          reason,
          setReason,
        })}
        {(match.purchaseOrders ?? []).length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium">{copy.linkedAllocation}</p>
            <p className="text-xs text-muted-foreground">{copy.linkedCredit}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {match.purchaseOrders.map((po) => (
                <Label key={po.tradeId} className="flex items-center justify-between gap-2">
                  <span className="truncate">
                    {po.containerNumber} ({copy.linkedDue} {po.unpaid})
                  </span>
                  <Input
                    aria-label={`Allocate to PO ${po.containerNumber}`}
                    className="max-w-32"
                    value={allocations[po.tradeId] ?? ""}
                    onChange={(event) =>
                      setAllocations((current) => ({
                        ...current,
                        [po.tradeId]: event.target.value,
                      }))
                    }
                    placeholder="0.00"
                  />
                </Label>
              ))}
            </div>
          </div>
        )}
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)} />
          {copy.linkedConfirm}
        </Label>
        <IntercompanyVoucherHistory
          relationshipId={match.match.relationshipId}
          companyId={companyId}
          sourceCompanyId={match.match.sourceCompanyId}
          destinationCompanyId={match.match.destinationCompanyId}
        />
      </div>
    );
  };

  const localSupplierChoice = renderLocalSupplierChoice(
    localSupplierEligible,
    localSupplierVoucher,
    canChoosePairedTransfer,
    setPairSupplierTransfer
  );
  return {
    match,
    previewQuery,
    buildMirror,
    localSupplierVoucher,
    localReceiptId,
    details: (
      <>
        {localSupplierChoice}
        {options.propertiesReceipt && (localReceiptId || paired) && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="properties-receipt-scope">
            {paired ? "Paired transfer" : "Properties only. No payment will be posted in the other company."}
            {options.allowPairedReceipt && (
              <Button type="button" variant="outline" size="sm" onClick={() => setPairedKey(paired ? "" : receiptKey)}>
                {paired ? "Use Properties only" : "Record paired transfer instead"}
              </Button>
            )}
          </div>
        )}
        {Details()}
      </>
    ),
  };
}

function supplierTransferEligibility(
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

function renderLocalSupplierChoice(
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
        {localSupplierVoucher
          ? "Local supplier voucher — posts only in this ERP company."
          : "Paired transfer — use only when money actually moves to Properties."}
      </span>
      {canChoosePairedTransfer && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setPairSupplierTransfer((current) => !current)}
        >
          {localSupplierVoucher ? "Record paired transfer instead" : "Use local supplier voucher"}
        </Button>
      )}
    </div>
  ) : null;
}

function shouldCheckVoucherMatch(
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
