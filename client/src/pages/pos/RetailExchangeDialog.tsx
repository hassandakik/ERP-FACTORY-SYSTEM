import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { fetchRetailCartPreview } from "./retailApi";
import { paymentFromAccount, type RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import {
  lookupRetailBarcode,
  makeKey,
  money,
  outstandingSaleCredit,
  readJson,
  type RetailPaymentDraft,
  type RetailPosItem,
  type RetailSale,
} from "./retailPosTypes";
import { RetailExchangeDialogContent } from "./RetailExchangeDialogContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

interface ExchangeResult {
  replayed: boolean;
  /** Net tender movement at the counter (collected now minus paid back). */
  balanceDue: number;
  receivableReversed?: number;
  tenderRefund?: number;
  refundValue: number;
  newSaleTotal: number;
  sale: RetailSale;
}

/**
 * Exchange = return items from the original sale + sell the replacement items,
 * in one server transaction. The original sale keeps its return record and the
 * replacement is a new sale, so both sides stay traceable.
 */
export function RetailExchangeDialog({
  sale,
  locationId,
  shiftId,
  canOverride = false,
  onOpenChange,
  onCompleted,
}: {
  sale: RetailSale | null;
  locationId: number | null;
  shiftId: number | null;
  canOverride?: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted: (sale: RetailSale) => void | Promise<void>;
}) {
  const { t } = useModuleTranslation(posCatalog);

  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const [returnQty, setReturnQty] = useState<Record<number, number>>({});
  const [noRestock, setNoRestock] = useState<Record<number, boolean>>({});
  const [reason, setReason] = useState("");
  const [newItems, setNewItems] = useState<Array<RetailPosItem & { exchangeQuantity: number }>>([]);
  const [scanText, setScanText] = useState("");
  const [refundAccount, setRefundAccount] = useState("");
  const [busy, setBusy] = useState(false);
  const [payments, setPayments] = useState<RetailPaymentDraft[]>([{ method: "cash", amount: 0, tenderedAmount: null }]);
  const { data: accounts } = useQuery<RetailPaymentAccounts>({
    queryKey: ["retail-payment-accounts", selectedCompany?.id],
    queryFn: () => readJson<RetailPaymentAccounts>("/api/pos/retail/payment-accounts"),
    enabled: Boolean(sale),
  });
  const attemptRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    setReturnQty({});
    setNoRestock({});
    setReason("");
    setNewItems([]);
    setScanText("");
    setRefundAccount("");
    setPayments([{ method: "cash", amount: 0, tenderedAmount: null }]);
    attemptRef.current = null;
  }, [sale?.id]);

  const replacementTotal = newItems.reduce((sum, item) => sum + item.exchangeQuantity * item.price, 0);
  // Exact exchange replacement price includes promotions and tax, just like
  // ordinary retail checkout. Never charge the customer's old catalogue price.
  const replacementLines = newItems.map((item) => ({ variantId: item.variantId, quantity: item.exchangeQuantity }));
  const replacementSignature = JSON.stringify({ locationId, replacementLines });
  const previewQuery = useQuery({
    queryKey: ["retail-exchange-preview", replacementSignature],
    queryFn: () => fetchRetailCartPreview(replacementLines, null, locationId ?? undefined),
    enabled: Boolean(sale && locationId && replacementLines.length),
    staleTime: 0,
  });
  const newTotal = previewQuery.data?.pricing.totalAmount ?? replacementTotal;
  useEffect(() => {
    const amount = Number(newTotal.toFixed(2));
    setPayments((current) => {
      if (current.length !== 1) return current;
      const payment = current[0];
      return [
        {
          ...payment,
          amount,
          tenderedAmount: payment.method === "cash" ? Math.max(amount, Number(payment.tenderedAmount ?? 0)) : null,
        },
      ];
    });
  }, [newTotal]);

  if (!sale) return null;

  const refundValue = sale.items.reduce(
    (sum, item) => sum + (returnQty[item.id] ?? 0) * (item.grossUnitPrice ?? item.unitPrice),
    0
  );
  // Mirrors the server: unpaid receivable is reversed first, and only the rest
  // is paid back to the original tenders. A reversal is not cash for the customer.
  const receivableReversed = Math.min(refundValue, outstandingSaleCredit(sale));
  const tenderRefund = Math.max(0, refundValue - receivableReversed);
  const onAccount = payments.reduce(
    (sum, payment) => (payment.method === "credit" ? sum + Number(payment.amount || 0) : sum),
    0
  );
  const collectedNow = payments.reduce(
    (sum, payment) => (payment.method === "credit" ? sum : sum + Number(payment.amount || 0)),
    0
  );
  const balance = (newItems.length ? collectedNow : 0) - tenderRefund;

  const scan = async (code = scanText) => {
    const barcode = code.trim();
    if (!barcode || !locationId) return;
    try {
      const result = await lookupRetailBarcode(barcode, locationId);
      if (result.kind === "unknown") throw new Error(t("pos.unknownBarcode", { barcode }));
      if (result.kind === "inactive") throw new Error(t("pos.thisItemIsArchived"));
      const item = result.item;
      setNewItems((current) => {
        const existing = current.find((entry) => entry.variantId === item.variantId);
        if (existing) {
          return current.map((entry) =>
            entry.variantId === item.variantId ? { ...entry, exchangeQuantity: entry.exchangeQuantity + 1 } : entry
          );
        }
        return [...current, { ...item, exchangeQuantity: 1 }];
      });
      setScanText("");
    } catch (error) {
      toast({
        title: t("pos.retailExchangeDialog.barcodeNotFound"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  };
  const submit = async () => {
    if (!locationId) return;
    const returnItems = Object.entries(returnQty)
      .filter(([, quantity]) => quantity > 0)
      .map(([saleItemId, quantity]) => ({
        saleItemId: Number(saleItemId),
        quantity,
        restock: !noRestock[Number(saleItemId)],
      }));
    const items = newItems.map((item) => ({ variantId: item.variantId, quantity: item.exchangeQuantity }));
    if (!returnItems.length || !items.length) {
      toast({ title: t("pos.retailExchangeDialog.chooseWhatIsReturnedAndWhat"), variant: "destructive" });
      return;
    }
    if (!previewQuery.data || previewQuery.isFetching) {
      toast({ title: t("pos.retailExchangeDialog.replacementPriceIsStillLoading"), variant: "destructive" });
      return;
    }
    if (
      !accounts ||
      payments.some((payment) => payment.method !== "credit" && !payment.ledgerAccountId && !payment.bankAccountId)
    ) {
      toast({ title: t("pos.retailExchangeDialog.selectAnAccountForEachReplacement"), variant: "destructive" });
      return;
    }
    if (Math.abs(payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0) - newTotal) > 0.005) {
      toast({ title: t("pos.retailExchangeDialog.replacementPaymentsMustEqualTheServer"), variant: "destructive" });
      return;
    }
    if (returnItems.some((line) => !line.restock) && !reason.trim()) {
      toast({ title: t("pos.retailExchangeDialog.explainWhyAReturnedExchangeItem"), variant: "destructive" });
      return;
    }
    const matchesRefundAccountCanOverride = () => refundAccount && (!canOverride || !accounts);
    if (matchesRefundAccountCanOverride()) {
      toast({ title: t("pos.retailExchangeDialog.aManagerMustSelectAValid"), variant: "destructive" });
      return;
    }
    const fingerprint = JSON.stringify({ sale: sale.id, shiftId, returnItems, items, payments, refundAccount, reason });
    const attemptKey = prepareAttempt(attemptRef, fingerprint);
    setBusy(true);
    try {
      const chosenRefundAccount = resolveRefundAccount(refundAccount, accounts);
      const buildApiRequestInput = () => ({
        idempotencyKey: attemptKey,
        saleId: sale.id,
        locationId,
        shiftId: shiftId ?? undefined,
        returnItems,
        newItems: items,
        payments,
        refundDestination: refundAccount ? "account" : "original",
        refundLedgerAccountId: chosenRefundAccount?.ledgerAccountId,
        refundBankAccountId: chosenRefundAccount?.bankAccountId,
        notes: reason.trim() || undefined,
      });
      const response = await apiRequest("POST", "/api/pos/retail/exchanges", buildApiRequestInput());
      const result = (await response.json()) as ExchangeResult;
      attemptRef.current = null;
      toast({
        title: result.replayed ? t("pos.exchangeAlreadyRecorded") : t("pos.exchangeCompleted"),
        description: describeBalance(result),
      });
      await onCompleted(result.sale);
    } catch (error) {
      toast({
        title: t("pos.retailExchangeDialog.exchangeFailed"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <RetailExchangeDialogContent
      sale={sale}
      onOpenChange={onOpenChange}
      returnQty={returnQty}
      setReturnQty={setReturnQty}
      canOverride={canOverride}
      noRestock={noRestock}
      setNoRestock={setNoRestock}
      scan={scan}
      scanText={scanText}
      setScanText={setScanText}
      locationId={locationId}
      newItems={newItems}
      setNewItems={setNewItems}
      newTotal={newTotal}
      payments={payments}
      setPayments={setPayments}
      accounts={accounts}
      tenderRefund={tenderRefund}
      refundAccount={refundAccount}
      setRefundAccount={setRefundAccount}
      reason={reason}
      setReason={setReason}
      refundValue={refundValue}
      receivableReversed={receivableReversed}
      onAccount={onAccount}
      previewQuery={previewQuery}
      balance={balance}
      submit={submit}
      busy={busy}
    />
  );
}

function describeBalance(result: ExchangeResult) {
  return result.balanceDue > 0
    ? posText("pos.customerPays2", { money: money(result.balanceDue) })
    : result.balanceDue < 0
      ? posText("pos.refund2", { money: money(-result.balanceDue) })
      : posText("pos.evenExchange");
}

function resolveRefundAccount(refundAccount: string, accounts: RetailPaymentAccounts) {
  const chosenRefundAccount = refundAccount && accounts ? paymentFromAccount(refundAccount, 1, accounts) : null;
  return chosenRefundAccount;
}

function prepareAttempt(attemptRef: RefObject<{ fingerprint: string; key: string } | null>, fingerprint: string) {
  if (!attemptRef.current || attemptRef.current.fingerprint !== fingerprint) {
    attemptRef.current = { fingerprint, key: makeKey("retail-exchange") };
  }
  return attemptRef.current.key;
}
