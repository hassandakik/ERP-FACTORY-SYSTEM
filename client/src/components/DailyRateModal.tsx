import { formatDatePattern } from "@/lib/format/dates";
import type { ClientErrorLike } from "@/lib/clientError";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { fxRevaluationSummary, readFxRevaluation, refreshAfterFxRevaluation } from "@/lib/fxRevaluationSummary";
import { invalidateExchangeRateReadModels } from "@/lib/invalidateExchangeRateReadModels";
import { RefreshCw, TrendingUp, Clock } from "lucide-react";

import { queryClient } from "@/lib/queryClient";
import { markDoneToday, type DailyRateModalProps } from "./DailyRateModalHelpers";
import { useDailyRateModalState, type RateFormData } from "./useDailyRateModalState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { currencyCatalog } from "@/i18n/catalog/currency";
import { errorToast } from "@/lib/errorToast";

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

  const createRateMutation = useMutation({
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
    onSuccess: async ({ savedCompanyId, savedDate, fxRevaluation }) => {
      // Only mark today's date after an acknowledged successful server save.
      markDoneToday(savedCompanyId, savedDate);
      const revaluation = fxRevaluationSummary(fxRevaluation);
      toast({
        title: t("currency.todaySExchangeRate"),
        description: revaluation.description,
        ...(revaluation.problem ? { variant: "destructive" as const } : {}),
      });
      refreshAfterFxRevaluation(fxRevaluation);
      setIsOpen(false);
      setChangeMode(false);
      await invalidateExchangeRateReadModels(savedCompanyId);
    },
    onError: (error: ClientErrorLike) => {
      // Another user set (or is setting) today's rate: reload the shared state
      // so this prompt closes instead of asking again.
      void queryClient.invalidateQueries({ queryKey: ["/api/exchange-rates/check-today", companyId] });
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("currency.saveFailed"), description: error.message, variant: "destructive" });
    },
  });

  const onSubmit = (data: RateFormData) => {
    if (!todayRateCheck?.today) {
      toast(errorToast(t("currency.businessDateUnavailable"), t("currency.reloadBeforeSavingAn")));
      return;
    }
    createRateMutation.mutate(data);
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

  const renderRefreshCw = () => (
    <div className="flex gap-2 justify-end">
      {changeMode ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => handleOpenChange(false)}
          disabled={createRateMutation.isPending}
          data-testid="button-cancel-rate-change"
        >
          {t("currency.cancel")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={handleUsePrevious}
          disabled={createRateMutation.isPending || !todayRateCheck?.today}
          data-testid="button-skip-rate"
        >
          {previousRateValue ? t("currency.usePreviousRate") : t("currency.skipForNow")}
        </Button>
      )}
      <Button
        type="submit"
        disabled={createRateMutation.isPending || !todayRateCheck?.today}
        data-testid="button-save-daily-rate"
      >
        {createRateMutation.isPending && <RefreshCw className="h-4 w-4 me-2 animate-spin" />}
        {changeMode ? t("currency.saveRate") : t("currency.setTodaySRate")}
      </Button>
    </div>
  );
  const currencies = { baseCurrency: company?.baseCurrency, displayCurrency: company?.displayCurrency };
  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            {changeMode ? t("currency.changeTodaySExchange") : t("currency.setTodaySExchange")}
          </DialogTitle>
          <DialogDescription>
            {changeMode ? t("currency.theNewRateApplies") : t("currency.noExchangeRateHas")}
            {todayRateCheck?.today
              ? formatDatePattern(new Date(`${todayRateCheck.today}T00:00:00`), "MMM d, yyyy")
              : t("currency.businessDateUnavailable2")}
            ).
          </DialogDescription>
        </DialogHeader>

        {previousRateValue && previousRateDate && (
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
        )}
        <Form {...form}>
          <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
            <FormField
              control={form.control}
              name="rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{tNode("currency.t1XToday", currencies)}</FormLabel>
                  <FormControl>
                    <NumericInput
                      {...field}
                      step="0.000001"
                      placeholder={t("currency.enterPer", currencies)}
                      autoFocus
                      data-testid="input-daily-rate"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {renderRefreshCw()}
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
