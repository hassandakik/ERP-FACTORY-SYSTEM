import { useJournalSplitEditor } from "./useJournalSplitEditor";
import { format } from "date-fns";
import { BookOpen } from "lucide-react";
import { ExchangeRateInput } from "@/components/ExchangeRateInput";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { DraftRestorePrompt } from "@/components/DraftRestorePrompt";
import { Card, CardContent } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { JournalAccountSidebar } from "./JournalAccountSidebar";
import { JournalEntriesGate } from "./JournalEntriesGate";
import { JournalFormDialogs } from "./JournalFormDialogs";
import type { useJournalFormModel } from "./useJournalFormModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

type Model = ReturnType<typeof useJournalFormModel>;

/** The voucher date as the yyyy-MM-dd text a date input takes. */
function dateInputValue(value: unknown): string {
  if (value instanceof Date) return format(value, "yyyy-MM-dd");
  return typeof value === "string" ? value : "";
}

export function JournalFormView({ model }: { model: Model }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const {
    selectedCurrency,
    transactionRate,
    setTransactionRate,
    hasJournalDraft,
    voucherIdToEdit,
    journalDraftAge,
    restoreJournalDraft,
    discardJournalDraft,
    journalForm,
    voucherToEdit,
    journalEffectiveDate,
    setJournalEffectiveDate,
  } = model;
  const { baseCurrency, displayCurrency } = useCurrencyContext();
  const { split, submit, editorModel } = useJournalSplitEditor(model);

  return (
    <div className="space-y-4">
      {displayCurrency && selectedCurrency === displayCurrency && selectedCurrency !== baseCurrency && (
        <div className="flex flex-wrap items-center gap-2 sm:gap-4 p-3 bg-muted/30 rounded-md">
          <span className="text-sm text-muted-foreground">{t("vouchers.transactionRate")}</span>
          <ExchangeRateInput
            value={transactionRate}
            onChange={setTransactionRate}
            selectedCurrency={selectedCurrency}
            disabled={selectedCurrency === "ZMW"}
          />
          {selectedCurrency === "ZMW" && (
            <span className="text-xs text-muted-foreground" data-testid="zmw-locked-journal-rate">
              {transactionRate ? t("vouchers.approvedRateForVoucher") : t("vouchers.noApprovedRateFor2")}
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col xl:flex-row gap-4">
        <Card className="flex-1 min-w-0">
          <CardContent className="p-0 sm:p-0">
            <div className="flex items-center gap-3 rounded-t-lg border-b bg-primary/10 p-4 sm:px-5">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                aria-hidden="true"
              >
                <BookOpen className="h-5 w-5" />
              </span>
              <div>
                <strong className="block text-base font-bold tracking-tight">{t("vouchers.journalVoucher")}</strong>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  {t("vouchers.recordBalancedDebitAnd")}
                </span>
              </div>
            </div>

            {hasJournalDraft && !voucherIdToEdit && journalDraftAge && (
              <div className="px-4 pt-4 sm:px-5">
                <DraftRestorePrompt
                  draftAge={journalDraftAge}
                  label={t("vouchers.unsavedJournalDraftFound")}
                  onRestore={restoreJournalDraft}
                  onDiscard={voidAsync(discardJournalDraft)}
                />
              </div>
            )}

            <Form {...journalForm}>
              <form noValidate onSubmit={voidAsync(journalForm.handleSubmit(submit))} className="space-y-5 p-4 sm:p-5">
                <div className="rounded-lg border bg-muted/40 p-3 flex items-center justify-between gap-4 flex-wrap">
                  <div>
                    <p className="text-sm font-semibold">
                      {voucherToEdit?.voucherNumber ? `#${voucherToEdit.voucherNumber}` : t("vouchers.newJournalEntry")}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t("vouchers.debitAndCreditMust")}</p>
                  </div>

                  <FormField
                    control={journalForm.control}
                    name="voucherDate"
                    render={({ field }) => (
                      <FormItem className="flex items-center gap-2 space-y-0 max-sm:w-full">
                        <FormLabel className="text-sm text-muted-foreground shrink-0">{t("vouchers.date")}</FormLabel>
                        <FormControl>
                          <Input
                            type="date"
                            value={dateInputValue(field.value)}
                            onChange={(event) =>
                              field.onChange(
                                event.target.value ? new Date(event.target.value + "T00:00:00") : new Date()
                              )
                            }
                            className="w-[180px] max-sm:w-full max-sm:flex-1"
                            data-testid="input-journal-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="shrink-0 flex items-center gap-1.5 max-sm:w-full">
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{t("vouchers.eff")}</span>
                    <Input
                      type="date"
                      className="w-36 max-sm:w-full max-sm:flex-1"
                      value={journalEffectiveDate}
                      onChange={(event) => setJournalEffectiveDate(event.target.value)}
                      data-testid="input-journal-effective-date"
                      title={t("vouchers.effectiveDateOptionalUsed")}
                      aria-label={t("vouchers.effectiveDateOptionalUsed2")}
                    />
                  </div>
                </div>

                <JournalEntriesGate model={editorModel} split={split} />
              </form>
            </Form>
          </CardContent>
        </Card>

        <JournalAccountSidebar model={model} />
      </div>

      <JournalFormDialogs model={model} />
    </div>
  );
}
