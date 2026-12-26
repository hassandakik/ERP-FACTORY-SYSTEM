import { ErrorText } from "@/components/error-help/ErrorText";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
/**
 * Phase 5: shared ERP / Factory / Properties currency accounting.
 *
 * Dated monetary revaluation is report-only by design. A realized FX journal
 * may be posted explicitly only for a valid, foreign-currency Phase 3 match.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { MonetaryFxExportMenu } from "./MonetaryFxExportMenu";
import { currency } from "./MonetaryFxAccountingHelpers";
import { useMonetaryFxAccountingState } from "./useMonetaryFxAccountingState";
import { MonetaryFxAccountingCard } from "./MonetaryFxAccountingCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monetaryFxCatalog } from "@/i18n/catalog/monetary-fx";

export default function MonetaryFxAccounting() {
  const { t, tNode } = useModuleTranslation(monetaryFxCatalog);
  const {
    voucher,
    accounts,
    account,
    setAccount,
    asOfDate,
    setAsOfDate,
    domain,
    setDomain,
    partyId,
    setPartyId,
    rates,
    valuation,
    realized,
    recognize,
  } = useMonetaryFxAccountingState();

  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="unified-monetary-fx">
      <PageHeader
        title={t("monetary-fx.multiCurrencyAccounting")}
        subtitle={t("monetary-fx.datedForeignExchangeRates")}
      >
        <MonetaryFxExportMenu
          asOfDate={asOfDate}
          rates={rates.data}
          valuation={valuation.data}
          realized={realized.data}
        />
      </PageHeader>
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="fx-asof">{t("monetary-fx.asOfDate")}</Label>
            <BrowseDateNavigation value={asOfDate} onChange={setAsOfDate} scopeKey="monetary-fx">
              <Input id="fx-asof" value={asOfDate} type="date" onChange={(e) => setAsOfDate(e.target.value)} />
            </BrowseDateNavigation>
          </div>
          <div className="flex items-end">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                void rates.refetch();
                if (account) void valuation.refetch();
                void realized.refetch();
              }}
            >
              {t("monetary-fx.refreshFxAnalysis")}
            </Button>
          </div>
        </CardContent>
      </Card>
      <RecordedRatesCard rates={rates} />
      <Card>
        <CardHeader>
          <CardTitle>{t("monetary-fx.t1CashAndBank")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("monetary-fx.originalTransactionsAndNative")}</p>
          <Label htmlFor="fx-account">{t("monetary-fx.cashOrBankAccount")}</Label>
          <Select
            value={account || "__none__"}
            onValueChange={(value) => setAccount(value === "__none__" ? "" : value)}
          >
            <SelectTrigger id="fx-account" className="h-10 w-full">
              <SelectValue placeholder={t("monetary-fx.selectBankOrCash")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">{t("monetary-fx.selectBankOrCash")}</SelectItem>
              {(accounts.data ?? []).map((a) => (
                <SelectItem key={a.accountKind + ":" + a.accountId} value={a.accountKind + ":" + a.accountId}>
                  {a.name} ({a.accountKind})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {valuation.isError && (
            <ErrorText className="text-sm text-destructive">{(valuation.error as Error).message}</ErrorText>
          )}
          {accounts.isError && (
            <ErrorText className="text-sm text-destructive">{(accounts.error as Error).message}</ErrorText>
          )}
          {valuation.data && (
            <>
              <DataTable
                columns={[
                  {
                    id: "currency",
                    header: t("monetary-fx.currency"),
                    className: "font-medium",
                    cell: (b) => b.currency,
                  },
                  { id: "native", header: t("monetary-fx.nativeBalance"), numeric: true, cell: (b) => b.nativeBalance },
                  {
                    id: "historical",
                    header: t("monetary-fx.historicalUsd"),
                    numeric: true,
                    cell: (b) => b.historicalUsdBasis,
                  },
                  {
                    id: "rate",
                    header: t("monetary-fx.datedUsdUnit"),
                    numeric: true,
                    cell: (b) => b.rate?.rateBasePerUnit ?? t("monetary-fx.missing"),
                  },
                  {
                    id: "translated",
                    header: t("monetary-fx.translatedUsd"),
                    numeric: true,
                    cell: (b) => currency(b.translatedUsd),
                  },
                  {
                    id: "difference",
                    header: t("monetary-fx.unrealizedDifference"),
                    numeric: true,
                    cell: (b) => currency(b.unrealizedDifferenceUsd),
                  },
                  {
                    id: "evidence",
                    header: t("monetary-fx.evidence"),
                    phone: "wide",
                    className: "text-xs",
                    cell: (b) => (
                      <>
                        {b.rate && (
                          <span>
                            {tNode("monetary-fx.effective", {
                              source: b.rate.source,
                              effectiveDate: b.rate.effectiveDate,
                            })}
                          </span>
                        )}
                        {b.issues.map((issue, i) => (
                          <p className="text-destructive" key={i}>
                            {issue}
                          </p>
                        ))}
                      </>
                    ),
                  },
                ]}
                rows={valuation.data.buckets}
                rowKey={(b) => b.currency}
                rowProps={() => ({ className: "align-top" })}
                emptyMessage=""
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground">{t("monetary-fx.historicalUsd")}</p>
                  <p className="font-semibold">{valuation.data.totals.historicalUsd}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">{t("monetary-fx.translatedUsd")}</p>
                  <p className="font-semibold">{currency(valuation.data.totals.translatedUsd)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">{t("monetary-fx.unrealizedUsdDifference")}</p>
                  <p className="font-semibold">{currency(valuation.data.totals.unrealizedDifferenceUsd)}</p>
                </div>
              </div>
              {valuation.data.totals.unresolvedCurrencies.length > 0 && (
                <p className="text-destructive text-sm">
                  {tNode("monetary-fx.totalWithheldUntilAll", {
                    value: " " + valuation.data.totals.unresolvedCurrencies.join(", "),
                  })}
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
      <MonetaryFxAccountingCard
        asOfDate={asOfDate}
        domain={domain}
        partyId={partyId}
        realized={realized}
        recognize={recognize}
        setDomain={setDomain}
        setPartyId={setPartyId}
        voucher={voucher}
      />
    </div>
  );
}

function RecordedRatesCard({ rates }: { rates: ReturnType<typeof useMonetaryFxAccountingState>["rates"] }) {
  const { t } = useModuleTranslation(monetaryFxCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("monetary-fx.recordedCompanyExchangeRates")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">{t("monetary-fx.storedCompanyRatesEffective")}</p>
        {rates.isError && <ErrorText className="text-sm text-destructive">{(rates.error as Error).message}</ErrorText>}
        <DataTable
          columns={[
            {
              id: "currency",
              header: t("monetary-fx.currency"),
              className: "font-medium",
              cell: (row) => row.currency,
            },
            {
              id: "perUnit",
              header: t("monetary-fx.usdPerUnit"),
              numeric: true,
              cell: (row) => row.rate?.rateBasePerUnit ?? t("monetary-fx.missing"),
            },
            {
              id: "perUsd",
              header: t("monetary-fx.unitsPerUsd"),
              numeric: true,
              cell: (row) => row.rate?.rateUnitPerBase ?? t("monetary-fx.missing"),
            },
            { id: "date", header: t("monetary-fx.effectiveDate"), value: (row) => row.rate?.effectiveDate },
            {
              id: "source",
              header: t("monetary-fx.storedDirection"),
              className: "text-xs text-muted-foreground",
              cell: (row) => row.rate?.source ?? t("monetary-fx.noRecordedRate"),
            },
          ]}
          rows={rates.data?.rates ?? []}
          rowKey={(row) => row.currency}
          emptyMessage=""
        />
      </CardContent>
    </Card>
  );
}
