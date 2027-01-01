import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { fxRevaluationSummary, readFxRevaluation, refreshAfterFxRevaluation } from "@/lib/fxRevaluationSummary";
import { exchangeRateReadModels } from "@/lib/invalidateExchangeRateReadModels";
import { TrendingUp, Clock } from "lucide-react";
import { markDoneToday, type DailyRateModalProps } from "./DailyRateModalHelpers";
import { useDailyRateModalState, type RateFormData } from "./useDailyRateModalState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { currencyCatalog } from "@/i18n/catalog/currency";
import { errorToast } from "@/lib/errorToast";
import { refreshLists } from "@/lib/refreshGroups";
import { useSaveAction } from "@/hooks/use-save-action";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField } from "@/components/form-dialog/FormDialogFields";

export function DailyRateModal({ companyId }: DailyRateModalProps) {
  const { t, tNode } = useModuleTranslation(currencyCatalog);
  const dailyRateModalState = useDailyRateModalState(companyId);
  const {
    toast,
    isOpen,
    setIsOpen,
    changeMode,
    setChangeMode,
    form,
    company,
    todayRateCheck,
    previousRateValue,
    previousRateDate,
  } = dailyRateModalState;

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (!open) setChangeMode(false);
  };

  const createRateMutation = useSaveAction({
    mutationFn: async (data: RateFormData) => {
      if (!todayRateCheck?.today || !company?.baseCurrency || !company?.displayCurrency) {
        throw new Error(t("currency.companyOrBusinessDate"));
      }
      const savedDate = todayRateCheck.today;
      const response = await apiRequest("POST", "/api/exchange-rates", {
        fromCurrency: company?.baseCurrency,
        toCurrency: company?.displayCurrency,
        rate: data.rate,
        // Use the company's own business date from the backend (not the device).
        effectiveDate: savedDate,
        daily: true,
      });
      return { response, savedCompanyId: companyId, savedDate, fxRevaluation: await readFxRevaluation(response) };
    },
    invalidate: ({ savedCompanyId }) => exchangeRateReadModels(savedCompanyId),
    success: ({ fxRevaluation }) => {
      const revaluation = fxRevaluationSummary(fxRevaluation);
      return {
        title: t("currency.todaySExchangeRate"),
        description: revaluation.description,
        ...(revaluation.problem ? { variant: "destructive" as const } : {}),
      };
    },
    onSaved: ({ savedCompanyId, savedDate, fxRevaluation }) => {
      // Only mark today's date after an acknowledged successful server save.
      markDoneToday(savedCompanyId, savedDate);
      refreshAfterFxRevaluation(fxRevaluation);
      setIsOpen(false);
      setChangeMode(false);
    },
    errorTitle: t("currency.saveFailed"),
    // Another user set (or is setting) today's rate: reload the shared state
    // so this prompt closes instead of asking again.
    onFailed: () => refreshLists([["/api/exchange-rates/check-today", companyId]]),
  });

  const onSubmit = async (data: RateFormData) => {
    if (!todayRateCheck?.today) {
      toast(errorToast(t("currency.businessDateUnavailable"), t("currency.reloadBeforeSavingAn")));
      return;
    }
    await createRateMutation.mutateAsync(data);
  };

  // "Use Previous Rate" must actually persist today's shared company rate (copied from
  // the most recent earlier rate) — merely closing the popup left no row for today, which
  // is why the popup kept reappearing for every user even after someone clicked this.
  const handleUsePrevious = () => {
    if (previousRateValue) {
      createRateMutation.mutate({ rate: String(previousRateValue) });
    } else {
      setIsOpen(false);
    }
  };

  if (!company?.displayCurrency || company.displayCurrency === "none") {
    return null;
  }

  const currencies = { baseCurrency: company?.baseCurrency, displayCurrency: company?.displayCurrency };
  return (
    <FormDialog
      open={isOpen}
      onOpenChange={handleOpenChange}
      form={form}
      // The rate to start from is put in the form before the dialog opens.
      resetValues={() => form.getValues()}
      submit={{
        whenInvalid: true,
        label: changeMode ? t("currency.saveRate") : t("currency.setTodaySRate"),
        disabled: !todayRateCheck?.today,
        testId: "button-save-daily-rate",
      }}
      onSubmit={onSubmit}
      otherErrors="caller"
      title={
        <span className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          {changeMode ? t("currency.changeTodaySExchange") : t("currency.setTodaySExchange")}
        </span>
      }
      description={<RateDescription changeMode={changeMode} todayRateCheck={todayRateCheck} />}
      cancel={{ label: t("currency.cancel"), hidden: !changeMode, testId: "button-cancel-rate-change" }}
      extraActions={
        changeMode ? undefined : (
          <Button
            type="button"
            variant="outline"
            onClick={handleUsePrevious}
            disabled={createRateMutation.isPending || !todayRateCheck?.today}
            data-testid="button-skip-rate"
          >
            {previousRateValue ? t("currency.usePreviousRate") : t("currency.skipForNow")}
          </Button>
        )
      }
      pending={createRateMutation.isPending}
      contentClassName="sm:max-w-md"
    >
      <PreviousRateNote
        changeMode={changeMode}
        company={company}
        previousRateDate={previousRateDate}
        previousRateValue={previousRateValue}
      />
      <FormNumberField
        control={form.control}
        name="rate"
        label={tNode("currency.t1XToday", currencies)}
        inputProps={{ step: "0.000001", placeholder: t("currency.enterPer", currencies), autoFocus: true }}
        testId="input-daily-rate"
      />
    </FormDialog>
  );
}

/** The rate in use until the new one is saved. */
function PreviousRateNote({
  changeMode,
  company,
  previousRateDate,
  previousRateValue,
}: Pick<
  ReturnType<typeof useDailyRateModalState>,
  "changeMode" | "company" | "previousRateDate" | "previousRateValue"
>) {
  const { t } = useModuleTranslation(currencyCatalog);
  if (!previousRateValue || !previousRateDate) return null;
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
      <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-muted-foreground">
        {changeMode ? t("currency.currentRate") : t("currency.lastRate")} ({previousRateDate}):{" "}
        <strong className="text-foreground">
          1 {company?.baseCurrency} = {previousRateValue.toLocaleString()} {company?.displayCurrency}
        </strong>
        {changeMode ? "" : ` ${t("currency.stillBeingUsedFor")}`}
      </span>
    </div>
  );
}

/** What the rate is for, and the business day it counts from. */
function RateDescription({
  changeMode,
  todayRateCheck,
}: Pick<ReturnType<typeof useDailyRateModalState>, "changeMode" | "todayRateCheck">) {
  const { t } = useModuleTranslation(currencyCatalog);
  return (
    <>
      {changeMode ? t("currency.theNewRateApplies") : t("currency.noExchangeRateHas")}
      {todayRateCheck?.today ? formatDate(`${todayRateCheck.today}T00:00:00`) : t("currency.businessDateUnavailable2")}
      ).
    </>
  );
}
