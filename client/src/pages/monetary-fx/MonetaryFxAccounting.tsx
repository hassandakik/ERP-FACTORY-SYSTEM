import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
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

export default function MonetaryFxAccounting() {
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
        title="Multi-Currency Accounting"
        subtitle="Dated foreign-exchange rates, monetary cash/bank valuation and separately recognized invoice/payment exchange differences — ERP, Factory and Rentals."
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
            <Label htmlFor="fx-asof">As-of date</Label>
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
              Refresh FX analysis
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Recorded company exchange rates</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Stored company rates effective on or before the selected business date. A blank rate means no verified rate
            is recorded; no market or future rates are substituted. Factory costing retains its separate rate
            convention.
          </p>
          {rates.isError && (
            <p className="text-sm text-destructive">
              {(rates.error as Error).message} <ErrorHelpButton />
            </p>
          )}
          <DataTable
            columns={[
              { id: "currency", header: "Currency", className: "font-medium", cell: (row) => row.currency },
              {
                id: "perUnit",
                header: "USD per unit",
                numeric: true,
                cell: (row) => row.rate?.rateBasePerUnit ?? "Missing",
              },
              {
                id: "perUsd",
                header: "Units per USD",
                numeric: true,
                cell: (row) => row.rate?.rateUnitPerBase ?? "Missing",
              },
              { id: "date", header: "Effective date", value: (row) => row.rate?.effectiveDate },
              {
                id: "source",
                header: "Stored direction",
                className: "text-xs text-muted-foreground",
                cell: (row) => row.rate?.source ?? "No recorded rate",
              },
            ]}
            rows={rates.data?.rates ?? []}
            rowKey={(row) => row.currency}
            emptyMessage=""
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>1. Cash and Bank — dated monetary revaluation</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Original transactions and native balances never change. When a company rate is saved, one automatic FX
            revaluation journal brings cash, bank, customer and loan balances to the new rate.
          </p>
          <Label htmlFor="fx-account">Cash or bank account</Label>
          <Select
            value={account || "__none__"}
            onValueChange={(value) => setAccount(value === "__none__" ? "" : value)}
          >
            <SelectTrigger id="fx-account" className="h-10 w-full">
              <SelectValue placeholder="Select bank or cash account..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Select bank or cash account...</SelectItem>
              {(accounts.data ?? []).map((a) => (
                <SelectItem key={a.accountKind + ":" + a.accountId} value={a.accountKind + ":" + a.accountId}>
                  {a.name} ({a.accountKind})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {valuation.isError && (
            <p className="text-sm text-destructive">
              {(valuation.error as Error).message} <ErrorHelpButton />
            </p>
          )}
          {accounts.isError && (
            <p className="text-sm text-destructive">
              {(accounts.error as Error).message} <ErrorHelpButton />
            </p>
          )}
          {valuation.data && (
            <>
              <DataTable
                columns={[
                  { id: "currency", header: "Currency", className: "font-medium", cell: (b) => b.currency },
                  { id: "native", header: "Native balance", numeric: true, cell: (b) => b.nativeBalance },
                  { id: "historical", header: "Historical USD", numeric: true, cell: (b) => b.historicalUsdBasis },
                  {
                    id: "rate",
                    header: "Dated USD / unit",
                    numeric: true,
                    cell: (b) => b.rate?.rateBasePerUnit ?? "Missing",
                  },
                  { id: "translated", header: "Translated USD", numeric: true, cell: (b) => currency(b.translatedUsd) },
                  {
                    id: "difference",
                    header: "Unrealized difference",
                    numeric: true,
                    cell: (b) => currency(b.unrealizedDifferenceUsd),
                  },
                  {
                    id: "evidence",
                    header: "Evidence",
                    phone: "wide",
                    className: "text-xs",
                    cell: (b) => (
                      <>
                        {b.rate && (
                          <span>
                            {b.rate.source} · effective {b.rate.effectiveDate}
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
                  <p className="text-muted-foreground">Historical USD</p>
                  <p className="font-semibold">{valuation.data.totals.historicalUsd}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Translated USD</p>
                  <p className="font-semibold">{currency(valuation.data.totals.translatedUsd)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Unrealized USD difference</p>
                  <p className="font-semibold">{currency(valuation.data.totals.unrealizedDifferenceUsd)}</p>
                </div>
              </div>
              {valuation.data.totals.unresolvedCurrencies.length > 0 && (
                <p className="text-destructive text-sm">
                  Total withheld until all currency evidence and dated rates are available:
                  {" " + valuation.data.totals.unresolvedCurrencies.join(", ")}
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
