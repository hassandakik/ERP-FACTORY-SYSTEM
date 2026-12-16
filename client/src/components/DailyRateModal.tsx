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
import { format } from "date-fns";
import { queryClient } from "@/lib/queryClient";
import { markDoneToday, type DailyRateModalProps } from "./DailyRateModalHelpers";
import { useDailyRateModalState, type RateFormData } from "./useDailyRateModalState";
import { voidAsync } from "@/lib/voidAsync";

export function DailyRateModal({ companyId }: DailyRateModalProps) {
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
        throw new Error("Company or business date is unavailable. Reload and try again.");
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
        title: "Today's exchange rate has been set",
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
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });

  const onSubmit = (data: RateFormData) => {
    if (!todayRateCheck?.today) {
      toast({
        title: "Business date unavailable",
        description: "Reload before saving an exchange rate.",
        variant: "destructive",
      });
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

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            {changeMode ? "Change Today's Exchange Rate" : "Set Today's Exchange Rate"}
          </DialogTitle>
          <DialogDescription>
            {changeMode
              ? "The new rate applies to every user from now on. Sales already posted keep their rate. ("
              : "No exchange rate has been set for today ("}
            {todayRateCheck?.today
              ? format(new Date(`${todayRateCheck.today}T00:00:00`), "MMM d, yyyy")
              : "business date unavailable"}
            ).
          </DialogDescription>
        </DialogHeader>

        {previousRateValue && previousRateDate && (
          <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
            <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">
              {changeMode ? "Current rate" : "Last rate"} ({previousRateDate}):{" "}
              <strong className="text-foreground">
                1 {company?.baseCurrency} = {previousRateValue.toLocaleString()} {company?.displayCurrency}
              </strong>
              {changeMode ? "" : " — still being used for display"}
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
                  <FormLabel>
                    1 {company?.baseCurrency} = X {company?.displayCurrency} (today)
                  </FormLabel>
                  <FormControl>
                    <NumericInput
                      {...field}
                      step="0.000001"
                      placeholder={`Enter ${company?.displayCurrency} per ${company?.baseCurrency}`}
                      autoFocus
                      data-testid="input-daily-rate"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex gap-2 justify-end">
              {changeMode ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                  disabled={createRateMutation.isPending}
                  data-testid="button-cancel-rate-change"
                >
                  Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleUsePrevious}
                  disabled={createRateMutation.isPending || !todayRateCheck?.today}
                  data-testid="button-skip-rate"
                >
                  {previousRateValue ? "Use Previous Rate" : "Skip for Now"}
                </Button>
              )}
              <Button
                type="submit"
                disabled={createRateMutation.isPending || !todayRateCheck?.today}
                data-testid="button-save-daily-rate"
              >
                {createRateMutation.isPending && <RefreshCw className="h-4 w-4 me-2 animate-spin" />}
                {changeMode ? "Save Rate" : "Set Today's Rate"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
