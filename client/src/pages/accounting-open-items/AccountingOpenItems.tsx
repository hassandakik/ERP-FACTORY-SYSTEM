import { CodeLabel } from "@/components/CodeLabel";
import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingOpenItemsCatalog } from "@/i18n/catalog/accounting-open-items";

import { type UseQueryResult } from "@tanstack/react-query";

function isRental(view: Result): view is RentalView {
  return "totals" in view;
}

/** Rental due schedule of one contract; column rules never touch its totals. */
function RentalScheduleCard({ rent, rentalModule, scope }: { rent: RentalView; rentalModule: string; scope: string }) {
  const { t, tNode } = useModuleTranslation(accountingOpenItemsCatalog);
  const rentRules = useToolbarColumnRules(
    rent.items,
    rentalScheduleColumns,
    scope,
    "open-items-rental",
    t("accounting-open-items.rentalScheduleColumnFilters")
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tNode("accounting-open-items.rental", { rentalModule, currency: rent.currency })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {Object.entries(rent.totals).map(([key, value]) => (
            <div key={key}>
              <p className="text-muted-foreground">
                <CodeLabel code={key} />
              </p>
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
                <th className="p-2">{t("accounting-open-items.dueMonth")}</th>
                <th className="p-2">{t("accounting-open-items.dueDate")}</th>
                <th className="p-2 text-end">{t("accounting-open-items.expected")}</th>
                <th className="p-2 text-end">{t("accounting-open-items.paid")}</th>
                <th className="p-2 text-end">{t("accounting-open-items.unpaid")}</th>
                <th className="p-2">{t("accounting-open-items.status")}</th>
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
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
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
    customer: t("accounting-open-items.customers"),
    supplier: t("accounting-open-items.erpSuppliers"),
    factory_supplier: t("accounting-open-items.factorySuppliers"),
    rentals: t("accounting-open-items.rentals"),
  };

  return (
    <div className="space-y-4 p-3 sm:p-5" data-testid="page-accounting-open-items">
      <PageHeader
        title={t("accounting-open-items.openItemReconciliation")}
        subtitle={t("accounting-open-items.matchPaymentsToPosted")}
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
            <Label htmlFor="open-item-domain">{t("accounting-open-items.area")}</Label>
            <OpenItemsAreaSelect
              domain={domain}
              setDomain={setDomain}
              setPartyId={setPartyId}
              options={options}
              optionsLabel={optionsLabel}
            />
          </div>
          <PartyIdField domain={domain} partyId={partyId} setPartyId={setPartyId} />
          <div className="space-y-1">
            <Label htmlFor="open-item-date">{t("accounting-open-items.asOfDateOptional")}</Label>
            <BrowseDateNavigation
              value={asOfDate}
              onChange={setAsOfDate}
              scopeKey={`open-items:${domain}:${partyId}:${rentalModule}`}
              active={!chargeId && !settlementId && !amount && !reason && !apply.isPending && !unmatch.isPending}
              navigationLabel={t("accounting-open-items.openItemsAsOf")}
            >
              <Input id="open-item-date" type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
            </BrowseDateNavigation>
          </div>
          <RefreshOpenItems ready={ready} query={query} />
        </CardContent>
      </Card>
      <OpenItemsStatus ready={ready} query={query} />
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

function RefreshOpenItems({ ready, query }: { ready: boolean; query: UseQueryResult<Result, Error> }) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <div className="flex items-end">
      <Button
        variant="outline"
        disabled={!ready || query.isFetching}
        onClick={voidAsync(() => query.refetch())}
        className="w-full"
      >
        {t("accounting-open-items.refresh")}
      </Button>
    </div>
  );
}

function OpenItemsAreaSelect({
  domain,
  setDomain,
  setPartyId,
  options,
  optionsLabel,
}: {
  domain: Domain;
  setDomain: (value: Domain) => void;
  setPartyId: (value: string) => void;
  options: Domain[];
  optionsLabel: Record<Domain, string>;
}) {
  return (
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
  );
}

function PartyIdField({
  domain,
  partyId,
  setPartyId,
}: {
  domain: Domain;
  partyId: string;
  setPartyId: (value: string) => void;
}) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <div className="space-y-1">
      <Label htmlFor="open-item-party">
        {" "}
        {domain === "rentals" ? t("accounting-open-items.rentalContractId") : t("accounting-open-items.partyId")}{" "}
      </Label>
      <NumericInput
        id="open-item-party"
        min={1}
        value={partyId}
        onChange={(e) => setPartyId(e.target.value)}
        placeholder={t("accounting-open-items.enterId")}
      />
    </div>
  );
}

function OpenItemsStatus({ ready, query }: { ready: boolean; query: UseQueryResult<Result, Error> }) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <>
      {query.isLoading && ready && (
        <p className="text-sm text-muted-foreground">{t("accounting-open-items.loadingEntries")}</p>
      )}
      {query.isError && (
        <ErrorText className="text-sm text-destructive" role="alert">
          {(query.error as Error).message}
        </ErrorText>
      )}
      {!ready && <p className="text-sm text-muted-foreground">{t("accounting-open-items.selectAnAreaAnd")}</p>}
    </>
  );
}
