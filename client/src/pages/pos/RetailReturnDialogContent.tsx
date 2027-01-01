// Extracted from ./RetailReturnDialog.tsx
import { formatDateTime } from "@/lib/format";
import { ArrowLeftRight, RotateCcw, Search, Printer } from "lucide-react";
import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { ignoreEnterInFields, runOnEnter } from "@/components/form-dialog/enterKeys";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { money, type RetailSale } from "./retailPosTypes";
import { RetailReturnLineRow } from "./RetailReturnLineRow";
import { RetailPaymentAccountPicker, type RetailPaymentAccounts } from "./RetailPaymentAccountSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch, SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export type Destination = "original" | "customer_credit" | "account";

export type ReturnLine = { quantity: number; restock: boolean };

export function RetailReturnDialogContent({
  open,
  lookup,
  term,
  setTerm,
  searching,
  locationId,
  sale,
  results,
  onPrint,
  choose,
  backToResults,
  onExchange,
  onOpenChange,
  lines,
  updateLine,
  canOverride,
  destination,
  setDestination,
  accounts,
  refundAccount,
  setRefundAccount,
  reason,
  setReason,
  estimatedRefund,
  submitting,
  returned,
  submit,
}: {
  open: boolean;
  lookup: () => Promise<void>;
  term: string;
  setTerm: Dispatch<SetStateAction<string>>;
  searching: boolean;
  locationId: number | null;
  sale: RetailSale | null;
  results: RetailSale[];
  onPrint: (sale: RetailSale) => void;
  choose: (selected: RetailSale) => void;
  backToResults: () => void;
  onExchange: (sale: RetailSale) => void;
  onOpenChange: (open: boolean) => void;
  lines: Record<number, ReturnLine>;
  updateLine: (id: number, patch: Partial<ReturnLine>) => void;
  canOverride: boolean;
  destination: Destination;
  setDestination: Dispatch<SetStateAction<Destination>>;
  accounts: RetailPaymentAccounts | undefined;
  refundAccount: string;
  setRefundAccount: Dispatch<SetStateAction<string>>;
  reason: string;
  setReason: Dispatch<SetStateAction<string>>;
  estimatedRefund: number;
  submitting: boolean;
  returned: { saleItemId: number; quantity: number; restock: boolean }[];
  submit: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const form = useForm();
  const searchBlocked = searching || !locationId;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      confirmDiscard={false}
      onSubmit={submit}
      pending={submitting}
      title={t("pos.retailReturnDialogContent.returnOrExchangeRetailItems")}
      description={t("pos.retailReturnDialogContent.lookUpTheOriginalSaleOnly")}
      contentClassName="max-h-[94vh] max-w-3xl overflow-y-auto"
      cancel={{ hidden: true }}
      submit={{
        hidden: !sale,
        disabled: !returned.length || (destination === "account" && !refundAccount),
        label: (
          <>
            <RotateCcw className="me-2 h-4 w-4" />
            {t("pos.confirmReturn")}
          </>
        ),
        pendingLabel: t("pos.refunding"),
      }}
    >
      <div className="flex gap-2">
        <Input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder={t("pos.retailReturnDialogContent.receiptProductNameSkuOrBarcode")}
          aria-label={t("pos.retailReturnDialogContent.findOriginalRetailSale")}
          onKeyDown={runOnEnter(() => {
            if (!searchBlocked) void lookup();
          })}
          autoFocus
          keepAutoFocusOnPhone
        />
        <Button type="button" disabled={searchBlocked} onClick={() => void lookup()}>
          <Search className="me-1 h-4 w-4" />
          {searching ? t("pos.finding") : t("pos.findSale")}
        </Button>
      </div>
      {!sale ? (
        <ReturnSaleResults results={results} onPrint={onPrint} choose={choose} />
      ) : (
        <div className="space-y-4" onKeyDown={ignoreEnterInFields}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <strong>{tNode("pos.retailReturnDialogContent.sale2", { id: sale.id })}</strong>
              <div className="text-xs text-muted-foreground">{sale.customerName || t("pos.walkIn")}</div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={backToResults}>
                {t("pos.retailReturnDialogContent.backToResults")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onExchange(sale);
                  onOpenChange(false);
                }}
              >
                <ArrowLeftRight className="me-1 h-4 w-4" /> {t("pos.retailReturnDialogContent.exchange")}
              </Button>
            </div>
          </div>
          <div className="max-h-[38vh] space-y-2 overflow-auto max-sm:max-h-none max-sm:overflow-visible">
            {sale.items.map((line) => (
              <RetailReturnLineRow
                key={line.id}
                line={line}
                chosen={lines[line.id] ?? { quantity: 0, restock: true }}
                canOverride={canOverride}
                updateLine={updateLine}
              />
            ))}
          </div>
          <div className="space-y-1">
            <label htmlFor="retail-refund-destination" className="text-sm font-medium">
              {t("pos.retailReturnDialogContent.refundDestination")}
            </label>
            <Select value={destination} onValueChange={(v) => setDestination(v as Destination)}>
              <SelectTrigger id="retail-refund-destination" className="h-9 w-full text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="original">
                  {t("pos.retailReturnDialogContent.originalTendersReverseUnpaidCreditFirst")}
                </SelectItem>
                <SelectItem value="customer_credit" disabled={!sale.customerId || !canOverride}>
                  {t("pos.retailReturnDialogContent.customerAccountCreditManager")}
                </SelectItem>
                <SelectItem value="account" disabled={!canOverride}>
                  {t("pos.retailReturnDialogContent.refundFromSelectedCashBankAccount")}
                </SelectItem>
              </SelectContent>
            </Select>
            {destination === "account" && (
              <RetailPaymentAccountPicker
                accounts={accounts}
                value={refundAccount}
                onValueChange={setRefundAccount}
                ariaLabel={t("pos.refundCashOrBank")}
                className="mt-2 w-full"
                testId="retail-refund-account"
              />
            )}
            {sale.customerId && (
              <p className="text-xs text-muted-foreground">
                {t("pos.retailReturnDialogContent.unpaidAmountsAreReversedOnThe")}
              </p>
            )}
          </div>
          <Textarea
            placeholder={t("pos.retailReturnDialogContent.returnReasonDamagedItemExplanation")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={2000}
            aria-label={t("pos.retailReturnDialogContent.returnReason")}
          />
          <div className="border-t pt-3 text-sm">
            {t("pos.retailReturnDialogContent.estimatedRefund")} <strong>{money(estimatedRefund)}</strong>
            <div className="text-xs text-muted-foreground">
              {t("pos.retailReturnDialogContent.finalAmountRecalculatedFromOriginalSale")}
            </div>
          </div>
        </div>
      )}
    </FormDialog>
  );
}

function ReturnSaleSummary({ result }: { result: RetailSale }) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  return (
    <div className="min-w-0 flex-1">
      <div className="font-semibold">
        {tNode("pos.retailReturnDialogContent.sale", { id: result.id, money: money(result.totalAmount) })}
      </div>
      <div className="text-xs text-muted-foreground">
        {formatDateTime(result.createdAt)} · {result.customerName || t("pos.walkIn")} · {result.status}
      </div>
      <div className="truncate text-xs text-muted-foreground">
        {result.items.map((line) => `${line.name} ${line.color}/${line.size}`).join(", ")}
      </div>
    </div>
  );
}

/** The sales found, to pick the one the items come back from. */
function ReturnSaleResults({
  results,
  onPrint,
  choose,
}: {
  results: RetailSale[];
  onPrint: (sale: RetailSale) => void;
  choose: (selected: RetailSale) => void;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="max-h-[42vh] space-y-2 overflow-auto max-sm:max-h-none max-sm:overflow-visible">
      {results.map((result) => (
        <div key={result.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3 text-sm">
          <ReturnSaleSummary result={result} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onPrint(result)}
            aria-label={t("pos.retailReturnDialogContent.printSale", { id: result.id })}
          >
            <Printer className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              result.status !== "completed" || !result.items.some((line) => line.quantity > line.returnedQuantity)
            }
            onClick={() => choose(result)}
          >
            {t("pos.retailReturnDialogContent.select")}
          </Button>
        </div>
      ))}
      {!results.length && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          {t("pos.retailReturnDialogContent.searchAReceiptOrItemTo")}
        </p>
      )}
    </div>
  );
}
