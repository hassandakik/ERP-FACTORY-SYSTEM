import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { intercompanyVoucherText } from "@/i18n/intercompanyVoucherTranslations";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type VoucherFormData } from "./voucherTypes";
import IntercompanyVoucherHistory from "./IntercompanyVoucherHistory";

const PREVIEW = "/api/intercompany-container-trading/payments/voucher-preview";
// A read-only matching check must never hold an ordinary receipt hostage for five minutes.
const PREVIEW_TIMEOUT_MS = 12_000;

type CashAccount = { id: number; companyId: number; type: "cash" | "bank"; name: string };
type PurchaseOrder = { tradeId: number; version: number; containerNumber: string; unpaid: string };
type VoucherMirrorMatch = {
  relationshipId: number;
  sourceCompanyId: number;
  destinationCompanyId: number;
  role: "source-receipt" | "destination-payment";
};
type Preview =
  | { matched: false }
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
  const accountKeys = useMemo(
    () => entries.map((row) => ({ accountType: row.accountType, accountId: row.accountId })),
    [entries]
  );
  const signature = JSON.stringify(accountKeys);
  const selectedKeys = accountKeys.filter((row) => row.accountId > 0);
  const localSupplierEligible =
    !!options.allowLocalSupplierVouchers &&
    selectedKeys.some((row) => row.accountType === "supplier") &&
    selectedKeys.every((row) => ["supplier", "ledger"].includes(row.accountType)) &&
    ["ledger", "bank"].includes(paymentAccountType);
  // Only a single supplier line can represent an actual paired cash transfer.
  // Mixed supplier/expense vouchers always use the ordinary local posting path.
  const canChoosePairedTransfer =
    enabled && voucherType === "Payment" && localSupplierEligible && selectedKeys.length === 1;
  useEffect(() => setPairSupplierTransfer(false), [signature, paymentAccountType, paymentAccountId]);
  const localSupplierVoucher = localSupplierEligible && !(canChoosePairedTransfer && pairSupplierTransfer);
  const shouldCheck =
    enabled &&
    !localSupplierVoucher &&
    companyId > 0 &&
    paymentAccountId > 0 &&
    accountKeys.some((row) => row.accountId > 0 && ["ledger", "supplier"].includes(row.accountType));
  const previewQuery = useQuery<Preview>({
    queryKey: [PREVIEW, companyId, voucherType, paymentAccountType, paymentAccountId, signature],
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
          entries: accountKeys.filter((row) => row.accountId > 0),
        },
        PREVIEW_TIMEOUT_MS
      );
      return (await response.json()) as Preview;
    },
    // A verified match is rechecked on posting by the server; avoid needless UI refetch churn.
    staleTime: 15_000,
  });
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
    if (shouldCheck && (!previewQuery.data || previewQuery.isError || previewQuery.isFetching)) {
      throw new Error("Verify the linked intercompany account before posting. Both companies must be online.");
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
        {renderNormalIntercompanyVoucherDiv(copy, selection, setCounterpart, optionsForOtherCompany, reference, setReference, evidence, setEvidence, reason, setReason)}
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

  const localSupplierChoice = localSupplierEligible ? (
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
  return {
    match,
    previewQuery,
    buildMirror,
    localSupplierVoucher,
    details: (
      <>
        {localSupplierChoice}
        {Details()}
      </>
    ),
  };
}

function renderNormalIntercompanyVoucherDiv(
  copy: ReturnType<typeof intercompanyVoucherText>,
  selection: string,
  setCounterpart: React.Dispatch<React.SetStateAction<string>>,
  optionsForOtherCompany: CashAccount[],
  reference: string,
  setReference: React.Dispatch<React.SetStateAction<string>>,
  evidence: string,
  setEvidence: React.Dispatch<React.SetStateAction<string>>,
  reason: string,
  setReason: React.Dispatch<React.SetStateAction<string>>
) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="ic-normal-counterpart">{copy.linkedCounterpart}</Label>
        <Select
          value={selection || "__none__"}
          onValueChange={(value) => setCounterpart(value === "__none__" ? "" : value)}
        >
          <SelectTrigger id="ic-normal-counterpart">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{copy.linkedSelectCash}</SelectItem>
            {optionsForOtherCompany.map((account) => (
              <SelectItem key={`${account.type}:${account.id}`} value={`${account.type}:${account.id}`}>
                {account.name} ({account.type})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-ref">{copy.linkedReference}</Label>
        <Input
          id="ic-normal-ref"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          placeholder={copy.linkedReference}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-evidence">{copy.linkedEvidence}</Label>
        <Input
          id="ic-normal-evidence"
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          placeholder={copy.linkedEvidence}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-reason">{copy.linkedReason}</Label>
        <Input
          id="ic-normal-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={copy.linkedReason}
        />
      </div>
    </div>
  );
}
