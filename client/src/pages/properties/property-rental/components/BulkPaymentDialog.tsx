import { LabelledInput } from "@/components/ui/labelled-input";
/**
 * BulkPaymentDialog — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useState, useMemo, useRef, useEffect, type Dispatch, type SetStateAction } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { CreditCard } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { CashAccount } from "../types";
import type { ContractedUnit } from "../../propertyRentalUnitFilterModel";
import { fmtMoneyCurrency } from "../utils";
import { useApiBase } from "../shared";
import { AccountSearchSelect } from "./AccountSearchSelect";
import { useRentalPaymentAccounts } from "@/hooks/rental/useRentalUnits";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { API } from "@/lib/api/endpoints";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, PropertyRentalMessage, propertyRentalText } from "@/i18n/catalog/property-rental";
import { saveErrorToast } from "@/lib/saveErrorToast";

type BulkPaymentResponse = {
  processed: number;
  results: Array<{
    contractId: number;
    paymentGroupId?: string;
    scheduled?: boolean;
    error?: string;
  }>;
};

/** One amount to pay per selected unit. */
function BulkPaymentUnitRows({
  units,
  amounts,
  setAmounts,
  testIdPrefix,
}: {
  units: ContractedUnit[];
  amounts: Record<number, string>;
  setAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  testIdPrefix: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <tbody>
      {units.map((u, idx) => {
        const cId = u.contract.id;
        const outstanding = u.outstanding ?? 0;
        return (
          <tr key={u.id} className={`border-t ${idx % 2 === 0 ? "" : "bg-muted/30"}`}>
            <td className="px-3 py-2 font-mono text-xs font-bold">{u.unitNumber}</td>
            <td className="px-3 py-2">{u.contract.tenantName}</td>
            <td className="px-3 py-2 text-end tabular-nums text-muted-foreground">
              {fmtMoneyCurrency(u.contract.rentalAmount, u.contract.currency)}
            </td>
            <td
              className={`px-3 py-2 text-end tabular-nums font-semibold ${
                outstanding > 0
                  ? "text-destructive-soft-foreground"
                  : outstanding < 0
                    ? "text-success-soft-foreground"
                    : "text-muted-foreground"
              }`}
            >
              {outstanding !== null ? fmtMoneyCurrency(Math.abs(outstanding), u.contract?.currency) : "—"}
            </td>
            <td className="px-3 py-2 text-end">
              <NumericInput
                aria-label={t("property-rental.amountToPay2", { unitNumber: String(u.unitNumber) })}
                step="0.01"
                min="0"
                className="w-28 text-end ms-auto"
                value={amounts[cId] ?? ""}
                onChange={(e) => setAmounts((prev) => ({ ...prev, [cId]: e.target.value }))}
                data-testid={`input-${testIdPrefix}-bulk-amount-${u.id}`}
              />
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

export // ──────────────────────────────────────────────────────────
// BULK PAYMENT DIALOG
// ──────────────────────────────────────────────────────────
function BulkPaymentDialog({
  units,
  cashAccounts: fallbackAccounts,
  testIdPrefix,
  onClose,
  onSuccess,
}: {
  units: ContractedUnit[];
  cashAccounts: CashAccount[];
  testIdPrefix: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const apiBase = useApiBase();
  const cashAccounts = useRentalPaymentAccounts(apiBase, fallbackAccounts);
  const { toast } = useToast();

  const today = getAppDate();
  const [paymentDate, setPaymentDate] = useState(today);
  const [scheduleFuturePayment, setScheduleFuturePayment] = useState(false);
  const [cashAccountId, setCashAccountId] = useState("");
  const defaultCashboxId =
    apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
  useEffect(() => {
    if (defaultCashboxId) setCashAccountId((old) => old || String(defaultCashboxId));
  }, [defaultCashboxId]);
  const [notes, setNotes] = useState("");
  // Per-unit amounts, defaulting to their outstanding (min 0)
  const [amounts, setAmounts] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    units.forEach((u) => {
      const outstanding = u.outstanding ?? 0;
      init[u.contract.id] = outstanding > 0 ? String(outstanding) : "";
    });
    return init;
  });

  const totalSelected = useMemo(() => {
    return Object.values(amounts).reduce((sum, v) => sum + (parseFloat(v) || 0), 0);
  }, [amounts]);

  const bulkRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const bulkPay = useMutation({
    mutationFn: async (): Promise<BulkPaymentResponse> => {
      const items = units
        .filter((u) => u.contract && parseFloat(amounts[u.contract.id] || "0") > 0)
        .map((u) => ({
          contractId: u.contract.id,
          cashAccountId: cashAccountId ? parseInt(cashAccountId) : null,
          amount: amounts[u.contract.id],
          currency: u.contract.currency || "USD",
          paymentDate,
          notes: notes || undefined,
          scheduleFuturePayment,
        }));
      if (items.length === 0) throw new Error(propertyRentalText("property-rental.noValidAmountsEntered"));
      // Same request id for a retry of unchanged items, so a lost response
      // replays the original payment groups instead of posting them twice.
      const fingerprint = JSON.stringify(items);
      const id = bulkRequest.current?.fingerprint === fingerprint ? bulkRequest.current.id : crypto.randomUUID();
      bulkRequest.current = { fingerprint, id };
      // The voucher-path guard requires a JSON object to attach its stable
      // clientRequestId. Sending a bare array made the server reject the write.
      const response = await apiRequest("POST", apiBase + "/payments/bulk", {
        items: items.map((item, index) => ({ ...item, clientRequestId: `${id}:${index}` })),
      });
      return (await response.json()) as BulkPaymentResponse;
    },
    onSuccess: async (data) => {
      bulkRequest.current = null;
      const confirmed = data.results.filter((row) => !row.error && !!row.paymentGroupId);
      const failed = data.results.filter((row) => !!row.error);
      const incomplete =
        confirmed.length + failed.length !== data.results.length || data.processed !== data.results.length;

      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
      await queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });

      if (failed.length > 0 || incomplete) {
        // A bulk call may partially succeed. Never resend already-posted
        // contracts when the operator retries the remaining failed items.
        setAmounts((previous) => {
          const next = { ...previous };
          for (const row of confirmed) next[row.contractId] = "";
          return next;
        });
        toast({
          title: t("property-rental.processedSomePaymentsNeed", { count: String(confirmed.length) }),
          description: failed.length
            ? t("property-rental.contract", {
                contractId: String(failed[0].contractId),
                error: String(failed[0].error),
              })
            : t("property-rental.notAllPaymentResults"),
          variant: "destructive",
        });
        return;
      }

      const isScheduled = confirmed.every((row) => row.scheduled);
      toast({
        title: isScheduled ? t("property-rental.paymentsScheduled") : t("property-rental.bulkPaymentRecorded"),
        description: isScheduled
          ? t("property-rental.tenantSScheduledFor", {
              count: String(confirmed.length),
              paymentDate: String(paymentDate),
            })
          : t("property-rental.tenantSPaid", { count: String(confirmed.length) }),
      });
      onSuccess();
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("property-rental.saveFailed") }),
  });

  const currencies = new Set(
    units.filter((u) => Number(amounts[u.contract.id]) > 0).map((u) => u.contract.currency || "USD")
  );
  const canSubmit =
    Object.values(amounts).some((v) => parseFloat(v) > 0) &&
    !bulkPay.isPending &&
    currencies.size === 1 &&
    !!cashAccountId;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col" data-testid={`dialog-${testIdPrefix}-bulk-pay`}>
        {renderDialogHeader(units)}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <AccountSearchSelect
              label={
                apiBase === API.properties.rental.path
                  ? t("property-rental.receivedIntoPropertiesAccount")
                  : t("property-rental.account")
              }
              accounts={cashAccounts}
              value={cashAccountId}
              onChange={setCashAccountId}
              placeholder={
                apiBase === API.properties.rental.path
                  ? t("property-rental.selectAccount")
                  : t("property-rental.chooseCashBankAccount")
              }
              testId={`select-${testIdPrefix}-bulk-cash`}
            />
          </div>
          <LabelledInput
            label={t("property-rental.paymentDate")}
            wrapperClassName=""
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            data-testid={`input-${testIdPrefix}-bulk-date`}
          />
          <LabelledInput
            label={t("property-rental.notesOptional")}
            wrapperClassName="sm:col-span-2"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("property-rental.eGMay2026")}
            data-testid={`input-${testIdPrefix}-bulk-notes`}
          />
          {today < paymentDate && (
            <div className="sm:col-span-2 flex items-center gap-3">
              <Switch
                id={`${testIdPrefix}-bulk-schedule-future`}
                checked={scheduleFuturePayment}
                onCheckedChange={setScheduleFuturePayment}
                data-testid={`switch-${testIdPrefix}-bulk-schedule-future`}
              />
              <label htmlFor={`${testIdPrefix}-bulk-schedule-future`} className="text-sm cursor-pointer select-none">
                {tNode("property-rental.scheduleFuturePayments", {
                  span: (
                    <span className="text-muted-foreground text-xs">
                      {tNode("property-rental.holdAsScheduledUntil", { paymentDate })}
                    </span>
                  ),
                })}
              </label>
            </div>
          )}
        </div>

        <div className="overflow-auto flex-1 mt-3 rounded-md border">
          <MobileCardsTable className="w-full text-sm">
            <thead className="bg-muted border-b sticky top-0">
              <tr>
                <th className="text-start px-3 py-2 font-semibold">{t("property-rental.unit2")}</th>
                <th className="text-start px-3 py-2 font-semibold">{t("property-rental.tenant")}</th>
                <th className="text-end px-3 py-2 font-semibold">{t("property-rental.monthlyRent")}</th>
                <th className="text-end px-3 py-2 font-semibold">{t("property-rental.outstanding2")}</th>
                <th className="text-end px-3 py-2 font-semibold">{t("property-rental.amountToPay")}</th>
              </tr>
            </thead>
            <BulkPaymentUnitRows units={units} amounts={amounts} setAmounts={setAmounts} testIdPrefix={testIdPrefix} />
            <tfoot className="border-t bg-muted/50 sticky bottom-0">
              <tr>
                <td colSpan={4} className="px-3 py-2 font-semibold text-end">
                  {t("property-rental.totalPayment")}
                </td>
                <td className="px-3 py-2 text-end font-bold text-lg tabular-nums">
                  {currencies.size > 1
                    ? t("property-rental.selectOneCurrency")
                    : fmtMoneyCurrency(totalSelected, [...currencies][0] || "USD")}
                </td>
              </tr>
            </tfoot>
          </MobileCardsTable>
        </div>

        <DialogFooter className="pt-3">
          <Button variant="outline" onClick={onClose}>
            {t("property-rental.cancel")}
          </Button>
          <Button
            onClick={() => bulkPay.mutate()}
            disabled={!canSubmit}
            data-testid={`button-${testIdPrefix}-bulk-pay-confirm`}
          >
            {bulkPay.isPending ? t("property-rental.processing") : t("property-rental.confirmBulkPayment")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function renderDialogHeader(units: ContractedUnit[]) {
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <CreditCard className="h-5 w-5" />
        <PropertyRentalMessage k="property-rental.bulkPaymentUnits" params={{ count: units.length }} />
      </DialogTitle>
    </DialogHeader>
  );
}
// ──────────────────────────────────────────────────────────
// TAB 1: PAYMENT
// ──────────────────────────────────────────────────────────
