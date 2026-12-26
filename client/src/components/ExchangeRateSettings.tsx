import { DataTable } from "@/components/ui/data-table";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Plus, TrendingUp } from "lucide-react";
import { useExchangeRateSettingsData, type ExchangeRateFormData } from "./useExchangeRateSettingsData";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { currencyCatalog } from "@/i18n/catalog/currency";

export function ExchangeRateSettings() {
  const { t, tNode } = useModuleTranslation(currencyCatalog);
  const exchangeRateSettingsData = useExchangeRateSettingsData();
  const {
    toast,
    formatDisplayDate,
    showForm,
    setShowForm,
    canEditRate,
    form,
    company,
    baseCurrency,
    displayCurrency,
    todayRateCheck,
    exchangeRates,
    isLoading,
    latestRate,
    createRateMutation,
  } = exchangeRateSettingsData;

  if (!company?.displayCurrency || company.displayCurrency === "none") {
    return (
      <Card>
        <ExchangeRatesCardHeader />
        <CardContent>
          <p className="text-muted-foreground text-sm">{t("currency.enableMultiCurrency")}</p>
        </CardContent>
      </Card>
    );
  }

  const onSubmit = (data: ExchangeRateFormData) => {
    if (!canEditRate || !todayRateCheck?.today) {
      toast({
        title: t("currency.cannotSaveExchange"),
        description: t("currency.companyBusinessDate"),
        variant: "destructive",
      });
      return;
    }
    createRateMutation.mutate(data);
  };

  const renderRefreshCw = () => (
    <Button
      type="submit"
      disabled={createRateMutation.isPending || !todayRateCheck?.today}
      data-testid="button-save-exchange-rate"
    >
      {createRateMutation.isPending && <RefreshCw className="h-4 w-4 me-2 animate-spin" />}
      {t("currency.saveRate")}
    </Button>
  );
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              {t("currency.exchangeRates")}
            </CardTitle>
            <CardDescription>
              {tNode("currency.conversionRates", {
                baseCurrency: company?.baseCurrency,
                displayCurrency: company?.displayCurrency,
              })}
            </CardDescription>
          </div>
          {canEditRate && (
            <Button
              onClick={() => setShowForm(!showForm)}
              size="sm"
              disabled={!todayRateCheck?.today}
              data-testid="button-add-exchange-rate"
            >
              <Plus className="h-4 w-4 me-1" />
              {t("currency.setRate")}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {latestRate && (
          <div className="p-4 bg-muted rounded-lg">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t("currency.latestEffectiveRate")}</p>
                <p className="text-2xl font-bold">
                  1 {company?.baseCurrency} = {parseFloat(latestRate.rate).toLocaleString()} {company?.displayCurrency}
                </p>
              </div>
              <Badge variant="secondary">
                {tNode("currency.effective", { effectiveDate: formatDisplayDate(latestRate.effectiveDate) })}
              </Badge>
            </div>
          </div>
        )}

        {todayRateCheck && !todayRateCheck.hasRate && (
          <p className="text-sm text-warning-soft-foreground" data-testid="exchange-rate-not-today">
            {tNode("currency.noRateRecorded", {
              today: todayRateCheck.today,
              value: latestRate ? t("currency.mostRecentEarlier") : t("currency.noUsableRate"),
            })}
          </p>
        )}
        {showForm && canEditRate && (
          <Card className="border-dashed">
            <CardContent className="pt-4">
              <Form {...form}>
                <form onSubmit={voidAsync(form.handleSubmit(onSubmit))} className="space-y-4" noValidate>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="rate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            1 {company?.baseCurrency} = X {company?.displayCurrency}
                          </FormLabel>
                          <FormControl>
                            <NumericInput
                              {...field}
                              step="0.000001"
                              placeholder={t("currency.enterPer", {
                                displayCurrency: String(displayCurrency),
                                baseCurrency: String(baseCurrency),
                              })}
                              data-testid="input-exchange-rate"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="effectiveDate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t("currency.effectiveDate")}</FormLabel>
                          <FormControl>
                            <Input {...field} type="date" data-testid="input-effective-date" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="flex gap-2">
                    {renderRefreshCw()}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowForm(false)}
                      data-testid="button-cancel-exchange-rate"
                    >
                      {t("currency.cancel")}
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}
        {exchangeRates.length > 0 && (
          <div>
            <h4 className="font-medium mb-2">{t("currency.rateHistory")}</h4>
            <RateHistoryTable exchangeRates={exchangeRates} formatDisplayDate={formatDisplayDate} />
          </div>
        )}

        {!isLoading && exchangeRates.length === 0 && !latestRate && (
          <p className="text-muted-foreground text-sm text-center py-4">
            {tNode("currency.noExchangeRatesSet", {
              value: canEditRate ? t("currency.setRateBefore") : t("currency.askAdminOwnerSet"),
            })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ExchangeRatesCardHeader() {
  const { t } = useModuleTranslation(currencyCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <TrendingUp className="h-5 w-5" />
        {t("currency.exchangeRates")}
      </CardTitle>
      <CardDescription>{t("currency.multiCurrencyNot")}</CardDescription>
    </CardHeader>
  );
}

function RateHistoryTable({
  exchangeRates,
  formatDisplayDate,
}: Pick<ReturnType<typeof useExchangeRateSettingsData>, "exchangeRates" | "formatDisplayDate">) {
  const { t } = useModuleTranslation(currencyCatalog);
  return (
    <DataTable
      rows={exchangeRates}
      rowKey={(rate) => rate.id}
      rowProps={(rate) => ({ "data-testid": `row-exchange-rate-${rate.id}` })}
      columns={[
        { id: "date", header: t("currency.date"), cell: (rate) => formatDisplayDate(rate.effectiveDate) },
        {
          id: "rate",
          header: t("currency.rate"),
          className: "font-mono",
          cell: (rate) => parseFloat(rate.rate).toLocaleString(),
        },
        {
          id: "conversion",
          header: t("currency.conversion"),
          className: "text-muted-foreground",
          cell: (rate) => (
            <>
              1 {rate.fromCurrency} = {parseFloat(rate.rate).toLocaleString()} {rate.toCurrency}
            </>
          ),
        },
      ]}
    />
  );
}
