import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./FactoryLoadingDispatchOverview.tsx
import { ArrowRight, FileCheck2, FileText, Loader2, ReceiptText, ShieldAlert, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type Overview } from "./FactoryDispatchOrderDashboardTypes";
import { FactoryLoadingDispatchSection, useFactoryLoadingDispatchState } from "./useFactoryLoadingDispatchState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DispatchTrip } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import type { TripFilter } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import type { UseQueryResult } from "@tanstack/react-query";
import type { DispatchList } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { ChargeSummaryCards, overviewChargeColumns } from "./overviewChargeColumns";
import { NoMatches } from "@/pages/stock-ledger/columnFilterParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
import { formatUsd } from "@/lib/moneyDisplay";

export type State = ReturnType<typeof useFactoryLoadingDispatchState>;

export type Tab = "trips" | "charges" | "invoice";

const NO_CHARGES: Overview["charges"] = [];
/** The complete charge list once the overview has loaded. */
function loadedCharges(finance: UseQueryResult<Overview, Error>) {
  return finance.data ? finance.data.charges : NO_CHARGES;
}

export function FactoryLoadingDispatchOverviewTabs({
  activeTab,
  setTab,
  trips,
  canViewFinancialDashboard,
  canCreate,
  filter,
  formatDisplayDateTime,
  navigate,
  openTrips,
  orderId,
  setCreateOpen,
  setFilter,
  tripsQuery,
  visibleTrips,
  finance,
  financialProblem,
  compare,
}: {
  activeTab: Tab;
  setTab: (value: Tab) => void;
  trips: DispatchTrip[];
  canViewFinancialDashboard: boolean;
  canCreate: boolean;
  filter: TripFilter;
  formatDisplayDateTime: (date: Date | string) => string;
  navigate: { state: State }["state"]["navigate"];
  openTrips: number;
  orderId: number;
  setCreateOpen: Dispatch<SetStateAction<boolean>>;
  setFilter: Dispatch<SetStateAction<TripFilter>>;
  tripsQuery: UseQueryResult<DispatchList, Error>;
  visibleTrips: DispatchTrip[];
  finance: UseQueryResult<Overview, Error>;
  financialProblem: boolean | undefined;
  compare: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const chargeRules = useToolbarColumnRules(
    loadedCharges(finance),
    overviewChargeColumns,
    `dispatch-simple-charges:${orderId}`,
    "dispatch-simple-charges",
    t("factory-loading.chargeColumnFilters")
  );
  const renderInvoiceProgress = () =>
    finance.data &&
    activeTab === "invoice" && (
      <>
        <InvoiceProgress data={finance.data} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">{t("factory-loading.postedTripReceivables")}</p>
            <p className="mt-1 font-mono text-xl font-semibold">
              {finance.data.schemaReady
                ? formatUsd(finance.data.summary.tripCustomerTotal)
                : t("factory-loading.notAvailable")}
            </p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground">{t("factory-loading.finalInvoiceTotal")}</p>
            <p className="mt-1 font-mono text-xl font-semibold">
              {finance.data.summary.finalized
                ? formatUsd(finance.data.summary.invoiceTotal)
                : t("factory-loading.pendingFinalization")}
            </p>
          </div>
        </div>
        {financialProblem && <AccountingProtectionOrIntegritNote />}
        {finance.data.notices.length > 0 && (
          <details className="rounded-lg border border-border px-3 py-2 text-xs">
            <summary className="cursor-pointer">
              {tNode("factory-loading.financialNotices", { count: finance.data.notices.length })}
            </summary>
            <ul className="mt-2 space-y-1 text-muted-foreground">
              {finance.data.notices.map((notice, index) => (
                <li key={index}>{notice}</li>
              ))}
            </ul>
          </details>
        )}
        <Button onClick={compare} variant="default" data-testid="dispatch-open-final-comparison">
          <FileCheck2 className="me-2 h-4 w-4" />{" "}
          {finance.data.summary.finalized
            ? t("factory-loading.viewFinalComparison")
            : t("factory-loading.reviewFinalizeLoading")}{" "}
          <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <p className="text-xs text-muted-foreground">{t("factory-loading.finalizationTakesPlaceOn")}</p>
      </>
    );
  return (
    <Card className="overflow-hidden border-border bg-card shadow-sm">
      <CardContent className="p-0">
        <Tabs value={activeTab} onValueChange={(value) => setTab(value as Tab)}>
          <TabsList
            variant="underline"
            className="flex w-full px-3 pt-3 sm:px-5"
            aria-label={t("factory-loading.dispatchManagementSections")}
          >
            <TabsTrigger value="trips" data-testid="dispatch-simple-tab-trips">
              <Truck className="h-4 w-4" />{" "}
              {tNode("factory-loading.trips", { count: <span className="text-xs opacity-70">({trips.length})</span> })}
            </TabsTrigger>
            {canViewFinancialDashboard && (
              <>
                <TabsTrigger value="charges" data-testid="dispatch-simple-tab-charges">
                  <ReceiptText className="h-4 w-4" /> {t("factory-loading.charges2")}
                </TabsTrigger>
                <TabsTrigger value="invoice" data-testid="dispatch-simple-tab-invoice">
                  <FileText className="h-4 w-4" /> {t("factory-loading.finalInvoice")}
                </TabsTrigger>
              </>
            )}
          </TabsList>
          <TabsContent value="trips" className="mt-0 p-3 sm:p-5">
            <FactoryLoadingDispatchSection
              canCreate={canCreate}
              filter={filter}
              formatDisplayDateTime={formatDisplayDateTime}
              navigate={navigate}
              openTrips={openTrips}
              orderId={orderId}
              setCreateOpen={setCreateOpen}
              setFilter={setFilter}
              trips={trips}
              tripsQuery={tripsQuery}
              visibleTrips={visibleTrips}
            />
          </TabsContent>
          {activeTab !== "trips" && canViewFinancialDashboard && (
            <TabsContent key={activeTab} value={activeTab} className="mt-0 space-y-4 p-3 sm:p-5">
              {finance.isPending && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingFinancialDetails")}
                </p>
              )}
              {finance.isError && (
                <ErrorText
                  className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
                  role="alert"
                >
                  {finance.error instanceof Error ? finance.error.message : t("factory-loading.unableToLoadFinancial")}
                </ErrorText>
              )}
              {finance.data && activeTab === "charges" && (
                <>
                  <p className="text-sm text-muted-foreground">{t("factory-loading.chargesStayLinkedTo")}</p>
                  <ChargeSummaryCards summary={finance.data.summary} />
                  {chargeRules.controls}
                  {finance.data.charges.length ? (
                    <ChargesTable rows={chargeRules.filteredRows} noMatches={chargeRules.noMatches} />
                  ) : (
                    <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
                      {t("factory-loading.noChargesRecordedYet")}
                    </p>
                  )}
                </>
              )}
              {renderInvoiceProgress()}
            </TabsContent>
          )}
        </Tabs>
      </CardContent>
    </Card>
  );
}

function AccountingProtectionOrIntegritNote() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-sm text-warning-soft-foreground"
    >
      <ShieldAlert className="h-4 w-4 shrink-0" /> {t("factory-loading.accountingProtectionOrIntegrit")}
    </p>
  );
}
/** Charge rows of the overview after column rules; the summary cards above keep every charge. */
function ChargesTable({ rows, noMatches }: { rows: Overview["charges"]; noMatches: boolean }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <MobileCardsTable className="w-full min-w-[560px] text-start text-sm">
        <thead className="bg-muted text-xs text-muted-foreground">
          <tr>
            <th className="p-3">{t("factory-loading.charge")}</th>
            <th className="p-3">{t("factory-loading.appliesTo")}</th>
            <th className="p-3">{t("factory-loading.status")}</th>
            <th className="p-3 text-end">{t("factory-loading.amount")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((charge) => (
            <tr key={charge.kind + "-" + charge.id}>
              <td className="p-3">
                <strong className="font-medium">{charge.name}</strong>
                <p className="text-xs text-muted-foreground">
                  {charge.accountName || charge.accountCode || t("factory-loading.noLedgerAccount")}
                </p>
              </td>
              <td className="p-3">
                {charge.dispatchNumber === null
                  ? t("factory-loading.originalLoading")
                  : t("factory-loading.trip2", { dispatchNumber: String(charge.dispatchNumber) })}
              </td>
              <td className="p-3">
                <Badge variant="outline">{charge.status.toLowerCase()}</Badge>
              </td>
              <td className="p-3 text-end font-mono">
                {charge.kind === "DISCOUNT" ? "− " : ""}
                {formatUsd(charge.amount)}
              </td>
            </tr>
          ))}
          {noMatches && <NoMatches colSpan={4} />}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function InvoiceProgress({ data }: { data: Overview }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4">
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{t("factory-loading.consolidatedInvoice")}</p>
        <h3 className="text-lg font-semibold">
          {data.summary.finalized
            ? data.invoice?.invoiceNumber || data.order.invoiceNumber || t("factory-loading.finalInvoice2")
            : t("factory-loading.notFinalized")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {tNode("factory-loading.ofTripsClosed", {
            customerName: data.order.customerName || t("factory-loading.customer"),
            closedTrips: data.summary.closedTrips,
            tripCount: data.summary.tripCount,
          })}
        </p>
      </div>
      <Badge variant={data.summary.finalized ? "secondary" : "outline"}>
        {data.summary.finalized
          ? t("factory-loading.finalized")
          : data.summary.signed
            ? t("factory-loading.reconciled")
            : t("factory-loading.awaitingFinalComparison")}
      </Badge>
    </div>
  );
}
