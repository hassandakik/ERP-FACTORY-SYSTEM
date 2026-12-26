import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { OpenItemsExportMenu } from "./AccountingOpenItemsExportMenu";
import type { Domain, RentalView, Result } from "./accountingOpenItemsTypes";
import { useAccountingOpenItemsData } from "./useAccountingOpenItemsData";
import { AccountingOpenItemsMatchingPanel } from "./AccountingOpenItemsMatchingPanel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { rentalDueMonth, rentalScheduleColumns } from "./rentalScheduleColumns";
import { voidAsync } from "@/lib/voidAsync";

function isRental(view: Result): view is RentalView {
  return "totals" in view;
}

/** Rental due schedule of one contract; column rules never touch its totals. */
function RentalScheduleCard({ rent, rentalModule, scope }: { rent: RentalView; rentalModule: string; scope: string }) {
  const rentRules = useToolbarColumnRules(
    rent.items,
    rentalScheduleColumns,
    scope,
    "open-items-rental",
    "Rental schedule column filters"
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Rental {rentalModule} · {rent.currency}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {Object.entries(rent.totals).map(([key, value]) => (
            <div key={key}>
              <p className="text-muted-foreground">{key.replace(/([A-Z])/g, " $1")}</p>
              <p className="font-semibold tabular-nums">
                {value} {rent.currency}
              </p>
            </div>
          ))}
        </div>
        {rentRules.controls}
        <div className="overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead>
              <tr className="border-b text-start">
                <th className="p-2">Due month</th>
                <th className="p-2">Due date</th>
                <th className="p-2 text-end">Expected</th>
                <th className="p-2 text-end">Paid</th>
                <th className="p-2 text-end">Unpaid</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rentRules.filteredRows.map((row) => (
                <tr
                  key={row.year + "-" + row.month}
                  className="border-b"
                  data-testid={`row-rent-due-${rentalDueMonth(row)}`}
                >
                  <td className="p-2">{rentalDueMonth(row)}</td>
                  <td className="p-2">{row.dueDate}</td>
                  <td className="p-2 text-end tabular-nums">{row.expectedAmount}</td>
                  <td className="p-2 text-end tabular-nums">{row.paidAmount}</td>
                  <td className="p-2 text-end tabular-nums">{row.outstandingAmount}</td>
                  <td className="p-2">{row.status}</td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </CardContent>
    </Card>
  );
}

export default function AccountingOpenItems() {
  const accountingOpenItemsData = useAccountingOpenItemsData();
  const {
    isFactory,
    isProperties,
    options,
    domain,
    setDomain,
    partyId,
    setPartyId,
    asOfDate,
    setAsOfDate,
    chargeId,
    setChargeId,
    settlementId,
    setSettlementId,
    amount,
    setAmount,
    reason,
    setReason,
    rentalModule,
    ready,
    query,
    apply,
    unmatch,
  } = accountingOpenItemsData;
  const view = query.data;
  const party = view && !isRental(view) ? view : null;
  const rent = view && isRental(view) ? view : null;
  const voucherHref = (id: number) =>
    isFactory
      ? `/factory/voucher-detail/${id}`
      : isProperties
        ? `/properties/voucher-detail/${id}`
        : `/voucher-detail/${id}`;
  const optionsLabel: Record<Domain, string> = {
    customer: "Customers",
    supplier: "ERP suppliers",
    factory_supplier: "Factory suppliers",
    rentals: "Rentals",
  };

  return (
    <div className="space-y-4 p-3 sm:p-5" data-testid="page-accounting-open-items">
      <PageHeader
        title="Open-item reconciliation"
        subtitle="Match payments to posted charges; accounting entries, currencies and balances remain unchanged."
      >
        <OpenItemsExportMenu
          asOfDate={asOfDate}
          party={party}
          partyLabel={optionsLabel[domain]}
          partyId={partyId}
          rent={rent}
          rentalModule={rentalModule}
        />
      </PageHeader>
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="open-item-domain">Area</Label>
            <Select
              value={domain}
              onValueChange={(value) => {
                setDomain(value as Domain);
                setPartyId("");
              }}
            >
              <SelectTrigger id="open-item-domain" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((v) => (
                  <SelectItem key={v} value={v}>
                    {optionsLabel[v]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="open-item-party"> {domain === "rentals" ? "Rental contract ID" : "Party ID"} </Label>
            <NumericInput
              id="open-item-party"
              min={1}
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              placeholder="Enter ID"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="open-item-date">As of date (optional)</Label>
            <BrowseDateNavigation
              value={asOfDate}
              onChange={setAsOfDate}
              scopeKey={`open-items:${domain}:${partyId}:${rentalModule}`}
              active={!chargeId && !settlementId && !amount && !reason && !apply.isPending && !unmatch.isPending}
              navigationLabel="Open items as-of date"
            >
              <Input id="open-item-date" type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
            </BrowseDateNavigation>
          </div>
          <div className="flex items-end">
            <Button
              variant="outline"
              disabled={!ready || query.isFetching}
              onClick={voidAsync(() => query.refetch())}
              className="w-full"
            >
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>
      {query.isLoading && ready && <p className="text-sm text-muted-foreground">Loading entries…</p>}
      {query.isError && (
        <p className="text-sm text-destructive" role="alert">
          {(query.error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {!ready && (
        <p className="text-sm text-muted-foreground">
          Select an area and enter the corresponding ID to view its items.
        </p>
      )}
      {rent && (
        <RentalScheduleCard
          rent={rent}
          rentalModule={rentalModule}
          scope={JSON.stringify(["open-items-rental", rentalModule, partyId, asOfDate])}
        />
      )}
      {party && (
        <AccountingOpenItemsMatchingPanel
          party={party}
          voucherHref={voucherHref}
          setChargeId={setChargeId}
          setSettlementId={setSettlementId}
          unmatch={unmatch}
          chargeId={chargeId}
          settlementId={settlementId}
          amount={amount}
          setAmount={setAmount}
          reason={reason}
          setReason={setReason}
          apply={apply}
          asOfDate={asOfDate}
        />
      )}
    </div>
  );
}
