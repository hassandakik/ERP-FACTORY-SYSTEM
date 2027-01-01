/**
 * BulkPaymentDialog — extracted sub-component.
 *
 * Extracted from PropertyRentalPage.tsx during the Phase 4 god-file split.
 */
import { useRef, useEffect } from "react";
import { z } from "zod";
import {
  BulkPaymentUnitRows,
  bulkPaymentMessage,
  bulkPaymentOutcome,
  outstandingAmounts,
  type BulkPaymentResponse,
} from "./bulkPaymentParts";
import { apiRequest } from "@/lib/queryClient";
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
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";
import { useSaveAction } from "@/hooks/use-save-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";

const bulkPaymentSchema = z.object({
  paymentDate: z.string(),
  scheduleFuturePayment: z.boolean(),
  cashAccountId: z.string(),
  notes: z.string(),
  /** Contract id to amount, as typed. */
  amounts: z.record(z.string(), z.string()),
});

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
  const today = getAppDate();
  const form = useFormDialogForm(bulkPaymentSchema, {
    paymentDate: today,
    scheduleFuturePayment: false,
    cashAccountId: "",
    notes: "",
    amounts: outstandingAmounts(units),
  });
  const { paymentDate, scheduleFuturePayment, cashAccountId, notes, amounts } = form.watch();
  const setAmounts = (next: Record<string, string>) => form.setValue("amounts", next, { shouldDirty: true });
  const defaultCashboxId =
    apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
  useEffect(() => {
    if (defaultCashboxId && !form.getValues("cashAccountId")) form.setValue("cashAccountId", String(defaultCashboxId));
  }, [defaultCashboxId, form]);
  const totalSelected = Object.values(amounts).reduce((sum, v) => sum + (parseFloat(v) || 0), 0);

  const bulkRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const bulkPay = useSaveAction({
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
    invalidate: [[apiBase + "/units"], [apiBase + "/payments/scheduled"], [apiBase + "/payments"]],
    waitForRefresh: true,
    success: (data) => bulkPaymentMessage(data, paymentDate),
    onSaved: (data) => {
      bulkRequest.current = null;
      const { confirmed, complete } = bulkPaymentOutcome(data);
      if (!complete) {
        // A bulk call may partially succeed. Never resend already-posted
        // contracts when the operator retries the remaining failed items.
        const paid = Object.fromEntries(confirmed.map((row) => [String(row.contractId), ""]));
        setAmounts({ ...form.getValues("amounts"), ...paid });
        return;
      }
      onSuccess();
      onClose();
    },
    errorTitle: t("property-rental.saveFailed"),
  });

  const currencies = new Set(
    units.filter((u) => Number(amounts[u.contract.id]) > 0).map((u) => u.contract.currency || "USD")
  );
  const canSubmit = Object.values(amounts).some((v) => parseFloat(v) > 0) && currencies.size === 1 && !!cashAccountId;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      onSubmit={() => bulkPay.mutateAsync()}
      submitKey="none"
      otherErrors="caller"
      title={
        <span className="flex items-center gap-2">
          <CreditCard className="h-5 w-5" />
          {tNode("property-rental.bulkPaymentUnits", { count: units.length })}
        </span>
      }
      submit={{
        label: t("property-rental.confirmBulkPayment"),
        pendingLabel: t("property-rental.processing"),
        disabled: !canSubmit,
        testId: `button-${testIdPrefix}-bulk-pay-confirm`,
      }}
      cancel={{ label: t("property-rental.cancel") }}
      pending={bulkPay.isPending}
      contentClassName="max-w-2xl max-h-[90vh]"
      contentTestId={`dialog-${testIdPrefix}-bulk-pay`}
    >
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
            onChange={(id) => form.setValue("cashAccountId", id, { shouldDirty: true })}
            placeholder={
              apiBase === API.properties.rental.path
                ? t("property-rental.selectAccount")
                : t("property-rental.chooseCashBankAccount")
            }
            testId={`select-${testIdPrefix}-bulk-cash`}
          />
        </div>
        <FormTextField
          control={form.control}
          name="paymentDate"
          label={t("property-rental.paymentDate")}
          inputProps={{ type: "date" }}
          testId={`input-${testIdPrefix}-bulk-date`}
        />
        <FormTextField
          control={form.control}
          name="notes"
          label={t("property-rental.notesOptional")}
          className="sm:col-span-2"
          inputProps={{ placeholder: t("property-rental.eGMay2026") }}
          testId={`input-${testIdPrefix}-bulk-notes`}
        />
        {today < paymentDate && (
          <div className="sm:col-span-2 flex items-center gap-3">
            <Switch
              id={`${testIdPrefix}-bulk-schedule-future`}
              checked={scheduleFuturePayment}
              onCheckedChange={(on) => form.setValue("scheduleFuturePayment", on, { shouldDirty: true })}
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

      <div className="overflow-auto max-h-[45vh] rounded-md border">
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
          <BulkPaymentUnitRows
            units={units}
            amounts={amounts}
            setAmount={(id, amount) => setAmounts({ ...amounts, [id]: amount })}
            testIdPrefix={testIdPrefix}
          />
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
    </FormDialog>
  );
}
