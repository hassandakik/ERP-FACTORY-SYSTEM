import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { makeKey, money, readJson, type SaleItem, type RetailSale } from "./retailPosTypes";
import { paymentFromAccount, type RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { RetailReturnDialogContent, type Destination, type ReturnLine } from "./RetailReturnDialogContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

export function RetailReturnDialog({
  open,
  locationId,
  shiftId,
  canOverride = false,
  busy,
  onOpenChange,
  onExchange,
  onPrint,
  onCompleted,
}: {
  open: boolean;
  locationId: number | null;
  shiftId: number | null;
  canOverride?: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onExchange: (sale: RetailSale) => void;
  onPrint: (sale: RetailSale) => void;
  onCompleted: (sale: RetailSale) => void | Promise<void>;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<RetailSale[]>([]);
  const [searching, setSearching] = useState(false);
  const [sale, setSale] = useState<RetailSale | null>(null);
  const [lines, setLines] = useState<Record<number, ReturnLine>>({});
  const [destination, setDestination] = useState<Destination>("original");
  const [refundAccount, setRefundAccount] = useState("");
  const { data: accounts } = useQuery<RetailPaymentAccounts>({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: () => readJson<RetailPaymentAccounts>("/api/pos/retail/payment-accounts"),
    enabled: open,
  });
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    if (open) return;
    setTerm("");
    setResults([]);
    setSale(null);
    setLines({});
    setReason("");
    setDestination("original");
    setRefundAccount("");
    attempt.current = null;
  }, [open]);

  const lookup = async () => {
    if (!locationId) return;
    const query = term.trim();
    if (!query) {
      toast({ title: t("pos.retailReturnDialog.enterAReceiptNumberOrItem"), variant: "destructive" });
      return;
    }
    setSearching(true);
    try {
      const params = new URLSearchParams({ locationId: String(locationId), limit: "25" });
      if (/^(?:#|R-?)?\d+$/i.test(query)) params.set("receipt", query);
      else params.set("search", query);
      const response = await apiRequest("GET", `/api/pos/retail/sales/search?${params}`);
      let data = (await response.json()) as RetailSale[];
      // Retail barcodes are often all digits. Check a receipt number first,
      // then search the same numeric input as an item barcode if no receipt matched.
      if (!data.length && params.has("receipt") && !query.startsWith("#")) {
        params.delete("receipt");
        params.set("barcode", query);
        const fallback = await apiRequest("GET", `/api/pos/retail/sales/search?${params}`);
        data = (await fallback.json()) as RetailSale[];
      }
      setResults(data);
      setSale(null);
    } catch (error) {
      toast({
        title: t("pos.retailReturnDialog.saleLookupFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setSearching(false);
    }
  };

  const choose = (selected: RetailSale) => {
    setSale(selected);
    setLines({});
    setDestination("original");
    setRefundAccount("");
    setReason("");
    attempt.current = null;
  };
  const updateLine = (id: number, patch: Partial<ReturnLine>) =>
    setLines((current) => ({ ...current, [id]: { ...(current[id] ?? { quantity: 0, restock: true }), ...patch } }));

  const returned = sale?.items.flatMap((line) => returnedLine(lines, line)) ?? [];
  const estimatedRefund =
    sale?.items.reduce((sum, line) => {
      const quantity = lines[line.id]?.quantity ?? 0;
      return sum + (line.grossUnitPrice ?? line.unitPrice) * quantity;
    }, 0) ?? 0;
  const submit = async () => {
    if (!sale || !locationId || !returned.length) return;
    const matchesRefundAccount = () => destination === "account" && (!refundAccount || !accounts);
    if (matchesRefundAccount()) {
      toast({ title: t("pos.retailReturnDialog.selectTheCashOrBankAccount"), variant: "destructive" });
      return;
    }
    if (destination === "customer_credit" && !sale.customerId) {
      toast({ title: t("pos.retailReturnDialog.accountCreditRequiresACustomerOn"), variant: "destructive" });
      return;
    }
    const missingDamageReason = () => returned.some((line) => !line.restock) && !reason.trim();
    if (missingDamageReason()) {
      toast({ title: t("pos.retailReturnDialog.explainWhyDamagedOrNonSellable"), variant: "destructive" });
      return;
    }
    // The same exact retry uses one key; edited lines/options use a fresh key.
    const signature = JSON.stringify({
      saleId: sale.id,
      locationId,
      returned,
      destination,
      refundAccount,
      reason: reason.trim(),
    });
    if (!attempt.current || attempt.current.signature !== signature) {
      attempt.current = { signature, key: makeKey("retail-return") };
    }
    setSubmitting(true);
    try {
      const chosenAccount =
        destination === "account" && accounts ? paymentFromAccount(refundAccount, 1, accounts) : null;
      const buildApiRequestInput = (activeAttemptCurrent: NonNullable<typeof attempt.current>) => ({
        locationId,
        shiftId: shiftId ?? undefined,
        idempotencyKey: activeAttemptCurrent.key,
        items: returned,
        refundDestination: destination,
        refundLedgerAccountId: chosenAccount?.ledgerAccountId,
        refundBankAccountId: chosenAccount?.bankAccountId,
        notes: reason.trim() || undefined,
      });
      const response = await apiRequest(
        "POST",
        `/api/pos/retail/sales/${sale.id}/returns`,
        buildApiRequestInput(attempt.current)
      );
      const data = (await response.json()) as { replayed: boolean; refundAmount: number; sale: RetailSale };
      const outcome = getOutcome(destination);
      toast({
        title: data.replayed ? t("pos.returnAlreadyRecorded") : t("pos.returnCompleted"),
        description: `${outcome}: ${money(data.refundAmount)}`,
      });
      attempt.current = null;
      await onCompleted(data.sale);
      onOpenChange(false);
    } catch (error) {
      toast({
        title: t("pos.retailReturnDialog.returnFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting && !busy) onOpenChange(next);
      }}
    >
      <RetailReturnDialogContent
        lookup={lookup}
        term={term}
        setTerm={setTerm}
        searching={searching}
        locationId={locationId}
        sale={sale}
        results={results}
        onPrint={onPrint}
        choose={choose}
        setSale={setSale}
        setLines={setLines}
        onExchange={onExchange}
        onOpenChange={onOpenChange}
        lines={lines}
        updateLine={updateLine}
        canOverride={canOverride}
        destination={destination}
        setDestination={setDestination}
        accounts={accounts}
        refundAccount={refundAccount}
        setRefundAccount={setRefundAccount}
        reason={reason}
        setReason={setReason}
        estimatedRefund={estimatedRefund}
        submitting={submitting}
        returned={returned}
        submit={submit}
      />
    </Dialog>
  );
}

function returnedLine(lines: Record<number, ReturnLine>, line: SaleItem) {
  const chosen = lines[line.id];
  return chosen?.quantity > 0
    ? [
        {
          saleItemId: line.id,
          quantity: chosen.quantity,
          restock: chosen.restock,
        },
      ]
    : [];
}

function getOutcome(destination: Destination) {
  return destination === "customer_credit"
    ? posText("pos.creditedToCustomerAccount")
    : destination === "account"
      ? posText("pos.refundedThroughSelectedAccount")
      : posText("pos.reversedRefundedAgainstOrigina");
}
