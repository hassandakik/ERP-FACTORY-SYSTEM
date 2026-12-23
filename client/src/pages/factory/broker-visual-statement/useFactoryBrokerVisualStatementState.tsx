import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./FactoryBrokerVisualStatement.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/formatNumber";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable } from "@/components/ui/data-table";
import { DollarSign } from "lucide-react";
import { useFactoryBrokerVisualStatementData } from "./useFactoryBrokerVisualStatementData";
export type { BrokerContainer, BrokerPayment } from "./useFactoryBrokerVisualStatementData";

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function fmt(n: number, decimals = 2) {
  if (!n || n === 0) return "";
  return formatNumber(Math.abs(n), decimals);
}

export function fmtSigned(n: number) {
  return n < 0 ? `−${fmt(n)}` : fmt(n);
}

/** An amount with its currency symbol, keeping the minus sign of money that came back. */
export function signedTotal(cc: string, n: number) {
  return `${n < 0 ? "−" : ""}${ccySymbol(cc)}${fmt(n)}`;
}

export function ccySymbol(cc: string) {
  if (cc === "EUR") return "€";
  if (cc === "AUD") return "A$";
  if (cc === "USD") return "$";
  return cc + " ";
}

export function useFactoryBrokerVisualStatementState() {
  const {
    formatDisplayDate,
    brokerId,
    setBrokerId,
    from,
    setFrom,
    setTo,
    to,
    brokers,
    error,
    refetch,
    suppliersFailed,
    retrySuppliers,
    isLoading,
    statement,
    containerTotals,
    paymentTotals,
    allCurrencies,
  } = useFactoryBrokerVisualStatementData();
  return {
    allCurrencies,
    brokerId,
    brokers,
    containerTotals,
    error,
    refetch,
    suppliersFailed,
    retrySuppliers,
    formatDisplayDate,
    from,
    isLoading,
    paymentTotals,
    setBrokerId,
    setFrom,
    setTo,
    statement,
    to,
  };
}

export function FactoryBrokerVisualStatementTableHeaderSection({
  allCurrencies,
  headers,
}: Pick<ReturnType<typeof useFactoryBrokerVisualStatementState>, "allCurrencies"> & {
  headers: {
    render: (
      field: "supplier" | "container" | "date" | "unitPrice" | "weight",
      surface: "desktop" | "mobile"
    ) => React.ReactNode;
  };
}) {
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow className="bg-muted/50 text-xs">
        <TableHead className="h-8 whitespace-nowrap">{headers.render("supplier", "desktop")}</TableHead>
        <TableHead className="h-8 whitespace-nowrap">{headers.render("container", "desktop")}</TableHead>
        <TableHead className="h-8 whitespace-nowrap">{headers.render("date", "desktop")}</TableHead>
        <TableHead className="h-8 text-end whitespace-nowrap">{headers.render("unitPrice", "desktop")}</TableHead>
        <TableHead className="h-8 text-end whitespace-nowrap">{headers.render("weight", "desktop")}</TableHead>
        {/* Goods Cost */}
        {allCurrencies.map((cc) => (
          <TableHead key={`g-${cc}`} className="h-8 text-end whitespace-nowrap text-blue-700 dark:text-blue-400">
            Goods {cc === "USD" ? "$" : ccySymbol(cc)}
          </TableHead>
        ))}
        {/* Freight */}
        {allCurrencies.map((cc) => (
          <TableHead key={`f-${cc}`} className="h-8 text-end whitespace-nowrap text-warning-soft-foreground">
            Freight {cc === "USD" ? "$" : ccySymbol(cc)}
          </TableHead>
        ))}
        {/* Commission */}
        {allCurrencies.map((cc) => (
          <TableHead key={`c-${cc}`} className="h-8 text-end whitespace-nowrap text-purple-700 dark:text-purple-400">
            Comm. {cc === "USD" ? "$" : ccySymbol(cc)}
          </TableHead>
        ))}
        {/* Grand Total */}
        {allCurrencies.map((cc) => (
          <TableHead key={`t-${cc}`} className="h-8 text-end whitespace-nowrap font-bold">
            Total {cc === "USD" ? "$" : ccySymbol(cc)}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

export function FactoryBrokerVisualStatementCardSection({
  allCurrencies,
  containerTotals,
  paymentTotals,
}: Pick<
  ReturnType<typeof useFactoryBrokerVisualStatementState>,
  "allCurrencies" | "containerTotals" | "paymentTotals"
>) {
  const balanceOf = (cc: string) => {
    const t = containerTotals[cc];
    const credit = t ? t.goods + t.freight + t.commission : 0;
    return credit - (paymentTotals[cc] || 0);
  };
  return (
    <Card>
      <ContainersCardHeader />
      <CardContent className="pt-0">
        <DataTable
          className="text-xs"
          emptyMessage=""
          rows={[
            {
              id: "credit",
              label: "Total Credit (owed to broker)",
              labelClassName: "font-medium",
              cellClassName: () => "font-medium",
              text: (cc: string) => {
                const t = containerTotals[cc];
                const total = t ? t.goods + t.freight + t.commission : 0;
                return total > 0 ? `${ccySymbol(cc)}${fmt(total)}` : "—";
              },
            },
            {
              id: "paid",
              label: "Operations (payments made)",
              labelClassName: "font-medium text-success-soft-foreground",
              cellClassName: () => "font-medium text-success-soft-foreground",
              text: (cc: string) => {
                const paid = paymentTotals[cc] || 0;
                return paid !== 0 ? signedTotal(cc, paid) : "—";
              },
            },
            {
              id: "balance",
              label: "Remaining Balance",
              labelClassName: "",
              rowClassName: "bg-muted/40 font-semibold",
              cellClassName: (cc: string) =>
                `font-bold ${balanceOf(cc) > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`,
              text: (cc: string) => {
                const bal = balanceOf(cc);
                return bal !== 0 ? signedTotal(cc, bal) : "—";
              },
            },
          ]}
          rowKey={(row) => row.id}
          rowProps={(row) => ({ className: row.rowClassName })}
          columns={[
            {
              id: "item",
              header: "Item",
              phone: "title",
              className: (row) => `py-2 ${row.labelClassName}`,
              cell: (row) => row.label,
            },
            ...allCurrencies.map((cc) => ({
              id: cc,
              header: cc,
              numeric: true,
              className: (row: { cellClassName: (cc: string) => string }) => `py-2 ${row.cellClassName(cc)}`,
              cell: (row: { text: (cc: string) => string }) => row.text(cc),
            })),
          ]}
        />

        <p className="text-xs text-muted-foreground mt-3">
          Balances shown in original currencies. Use the exchange rates in the existing broker ledger for USD
          conversion. Red = still owed to broker. Green = overpaid.
        </p>
      </CardContent>
    </Card>
  );
}

export function FactoryBrokerStatementFilters({
  brokerId,
  brokers,
  from,
  setBrokerId,
  setFrom,
  setTo,
  to,
}: Pick<
  ReturnType<typeof useFactoryBrokerVisualStatementState>,
  "brokerId" | "brokers" | "from" | "setBrokerId" | "setFrom" | "setTo" | "to"
>) {
  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="space-y-1 min-w-[220px]">
            <Label>Broker</Label>
            <Select value={brokerId} onValueChange={setBrokerId} disabled={brokers.length === 0}>
              <SelectTrigger data-testid="select-broker" aria-label="Broker">
                <SelectValue placeholder={brokers.length === 0 ? "No brokers found" : "Select broker…"} />
              </SelectTrigger>
              <SelectContent>
                {brokers.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <BrowseRangeNavigation
            from={from}
            to={to}
            onChange={(from, to) => {
              setFrom(from);
              setTo(to);
            }}
            scopeKey="broker-visual-statement"
          >
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <FromDateField from={from} setFrom={setFrom} />
              <div className="space-y-1">
                <Label>To date</Label>
                <Input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  aria-label="To date"
                  data-testid="input-date-to"
                  className="w-full sm:w-[160px]"
                />
              </div>
            </div>
          </BrowseRangeNavigation>

          {(from || to) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFrom("");
                setTo("");
              }}
              data-testid="button-clear-dates"
            >
              Clear dates
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function ContainersCardHeader() {
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <DollarSign className="h-4 w-4" />
        Statement Summary
      </CardTitle>
    </CardHeader>
  );
}

function FromDateField({ from, setFrom }: { from: string; setFrom: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <Label>From date</Label>
      <Input
        type="date"
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        aria-label="From date"
        data-testid="input-date-from"
        className="w-full sm:w-[160px]"
      />
    </div>
  );
}
