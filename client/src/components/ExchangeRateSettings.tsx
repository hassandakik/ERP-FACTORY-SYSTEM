import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Plus, TrendingUp } from "lucide-react";
import { useExchangeRateSettingsData, type ExchangeRateFormData } from "./useExchangeRateSettingsData";
import { voidAsync } from "@/lib/voidAsync";

export function ExchangeRateSettings() {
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
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Exchange Rates
          </CardTitle>
          <CardDescription>Multi-currency is not enabled for this company.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">
            To enable multi-currency, set a display currency for this company in the Companies settings.
          </p>
        </CardContent>
      </Card>
    );
  }

  const onSubmit = (data: ExchangeRateFormData) => {
    if (!canEditRate || !todayRateCheck?.today) {
      toast({
        title: "Cannot save exchange rate",
        description: "The company business date is unavailable or your role cannot edit rates.",
        variant: "destructive",
      });
      return;
    }
    createRateMutation.mutate(data);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Exchange Rates
            </CardTitle>
            <CardDescription>
              {company?.baseCurrency} to {company?.displayCurrency} conversion rates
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
              Set Rate
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {latestRate && (
          <div className="p-4 bg-muted rounded-lg">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Latest effective rate (as of the company business date)</p>
                <p className="text-2xl font-bold">
                  1 {company?.baseCurrency} = {parseFloat(latestRate.rate).toLocaleString()} {company?.displayCurrency}
                </p>
              </div>
              <Badge variant="secondary">Effective: {formatDisplayDate(latestRate.effectiveDate)}</Badge>
            </div>
          </div>
        )}

        {todayRateCheck && !todayRateCheck.hasRate && (
          <p className="text-sm text-warning-soft-foreground" data-testid="exchange-rate-not-today">
            No rate recorded for {todayRateCheck.today}.{" "}
            {latestRate
              ? "The most recent earlier rate remains available for applicable new transactions."
              : "No usable rate is available. Foreign-currency transactions require a confirmed rate."}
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
                              placeholder={`Enter ${displayCurrency} per ${baseCurrency}`}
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
                          <FormLabel>Effective Date</FormLabel>
                          <FormControl>
                            <Input {...field} type="date" data-testid="input-effective-date" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      disabled={createRateMutation.isPending || !todayRateCheck?.today}
                      data-testid="button-save-exchange-rate"
                    >
                      {createRateMutation.isPending && <RefreshCw className="h-4 w-4 me-2 animate-spin" />}
                      Save Rate
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowForm(false)}
                      data-testid="button-cancel-exchange-rate"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}

        {exchangeRates.length > 0 && (
          <div>
            <h4 className="font-medium mb-2">Rate History</h4>
            <Table mobileLayout="cards">
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Rate</TableHead>
                  <TableHead>Conversion</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exchangeRates.map((rate) => (
                  <TableRow key={rate.id} data-testid={`row-exchange-rate-${rate.id}`}>
                    <TableCell>{formatDisplayDate(rate.effectiveDate)}</TableCell>
                    <TableCell className="font-mono">{parseFloat(rate.rate).toLocaleString()}</TableCell>
                    <TableCell className="text-muted-foreground">
                      1 {rate.fromCurrency} = {parseFloat(rate.rate).toLocaleString()} {rate.toCurrency}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {!isLoading && exchangeRates.length === 0 && !latestRate && (
          <p className="text-muted-foreground text-sm text-center py-4">
            No exchange rates set for this company's currency pair.{" "}
            {canEditRate
              ? "Set a rate before accepting foreign-currency transactions."
              : "Ask an Admin or Owner to set a rate."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
