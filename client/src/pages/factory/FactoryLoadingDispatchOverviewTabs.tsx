// Extracted from ./FactoryLoadingDispatchOverview.tsx
import { ArrowRight, FileCheck2, FileText, Loader2, ReceiptText, ShieldAlert, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtAmount, type Overview } from "./FactoryDispatchOrderDashboardTypes";
import { FactoryLoadingDispatchSection, useFactoryLoadingDispatchState } from "./useFactoryLoadingDispatchState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DispatchTrip } from "@/pages/factory/FactoryLoadingDispatchTripEditor";
import type { TripFilter } from "@/pages/factory/FactoryLoadingDispatchTripEditor";
import type { UseQueryResult } from "@tanstack/react-query";
import type { DispatchList } from "@/pages/factory/FactoryLoadingDispatchTripEditor";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export type State = ReturnType<typeof useFactoryLoadingDispatchState>;

export type Tab = "trips" | "charges" | "invoice";

const triggerClass =
  "rounded-none border-b-2 border-transparent px-3 py-3 font-semibold data-[state=active]:border-blue-500 data-[state=active]:bg-transparent data-[state=active]:text-blue-600 data-[state=active]:shadow-none dark:data-[state=active]:text-blue-300";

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
  return (
    <Card className="overflow-hidden border-border bg-card shadow-sm">
      <CardContent className="p-0">
        <Tabs value={activeTab} onValueChange={(value) => setTab(value as Tab)}>
          <TabsList
            variant="underline"
            className="flex w-full px-3 pt-3 sm:px-5"
            aria-label="Dispatch management sections"
          >
            <TabsTrigger value="trips" data-testid="dispatch-simple-tab-trips" className={triggerClass}>
              <Truck className="h-4 w-4" /> Trips <span className="text-xs opacity-70">({trips.length})</span>
            </TabsTrigger>
            {canViewFinancialDashboard && (
              <>
                <TabsTrigger value="charges" data-testid="dispatch-simple-tab-charges" className={triggerClass}>
                  <ReceiptText className="h-4 w-4" /> Charges
                </TabsTrigger>
                <TabsTrigger value="invoice" data-testid="dispatch-simple-tab-invoice" className={triggerClass}>
                  <FileText className="h-4 w-4" /> Final Invoice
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
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading financial details…
                </p>
              )}
              {finance.isError && (
                <p className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive" role="alert">
                  {finance.error instanceof Error ? finance.error.message : "Unable to load financial details"}
                </p>
              )}
              {finance.data && activeTab === "charges" && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Charges stay linked to their dispatch. Open a trip to add or change its charges.
                  </p>
                  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                    {(
                      [
                        ["Trip billable", finance.data.summary.billableCharges],
                        ["Trip discounts", finance.data.summary.discounts],
                        ["Original loading charges", finance.data.summary.originalOrderCharges],
                        ["Internal costs", finance.data.summary.internalExpenses],
                      ] as const
                    ).map(([label, amount]) => (
                      <div key={label} className="rounded-lg border border-border bg-muted/20 p-3">
                        <p className="text-xs text-muted-foreground">{label}</p>
                        <p className="mt-1 font-mono text-base font-semibold">$ {fmtAmount(amount)}</p>
                      </div>
                    ))}
                  </div>
                  {finance.data.charges.length ? (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <MobileCardsTable className="w-full min-w-[560px] text-left text-sm">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                          <tr>
                            <th className="p-3">Charge</th>
                            <th className="p-3">Applies to</th>
                            <th className="p-3">Status</th>
                            <th className="p-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {finance.data.charges.map((charge) => (
                            <tr key={charge.kind + "-" + charge.id}>
                              <td className="p-3">
                                <strong className="font-medium">{charge.name}</strong>
                                <p className="text-xs text-muted-foreground">
                                  {charge.accountName || charge.accountCode || "No ledger account"}
                                </p>
                              </td>
                              <td className="p-3">
                                {charge.dispatchNumber === null ? "Original loading" : "Trip #" + charge.dispatchNumber}
                              </td>
                              <td className="p-3">
                                <Badge variant="outline">{charge.status.toLowerCase()}</Badge>
                              </td>
                              <td className="p-3 text-right font-mono">
                                {charge.kind === "DISCOUNT" ? "− " : ""}$ {fmtAmount(charge.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </MobileCardsTable>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
                      No charges recorded yet.
                    </p>
                  )}
                </>
              )}
              {finance.data && activeTab === "invoice" && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4">
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Consolidated invoice</p>
                      <h3 className="text-lg font-semibold">
                        {finance.data.summary.finalized
                          ? finance.data.invoice?.invoiceNumber || finance.data.order.invoiceNumber || "Final invoice"
                          : "Not finalized"}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {finance.data.order.customerName || "Customer"} · {finance.data.summary.closedTrips} of{" "}
                        {finance.data.summary.tripCount} trips closed
                      </p>
                    </div>
                    <Badge variant={finance.data.summary.finalized ? "secondary" : "outline"}>
                      {finance.data.summary.finalized
                        ? "Finalized"
                        : finance.data.summary.signed
                          ? "Reconciled"
                          : "Awaiting final comparison"}
                    </Badge>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-border p-4">
                      <p className="text-xs text-muted-foreground">Posted trip receivables</p>
                      <p className="mt-1 font-mono text-xl font-semibold">
                        {finance.data.schemaReady
                          ? "$ " + fmtAmount(finance.data.summary.tripCustomerTotal)
                          : "Not available"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border p-4">
                      <p className="text-xs text-muted-foreground">Final invoice total</p>
                      <p className="mt-1 font-mono text-xl font-semibold">
                        {finance.data.summary.finalized
                          ? "$ " + fmtAmount(finance.data.summary.invoiceTotal)
                          : "Pending finalization"}
                      </p>
                    </div>
                  </div>
                  {financialProblem && (
                    <p
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-amber-400/50 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0" /> Accounting protection or integrity needs attention.
                      Review the detailed records before finalizing.
                    </p>
                  )}
                  {finance.data.notices.length > 0 && (
                    <details className="rounded-lg border border-border px-3 py-2 text-xs">
                      <summary className="cursor-pointer">Financial notices ({finance.data.notices.length})</summary>
                      <ul className="mt-2 space-y-1 text-muted-foreground">
                        {finance.data.notices.map((notice, index) => (
                          <li key={index}>{notice}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <Button onClick={compare} variant="default" data-testid="dispatch-open-final-comparison">
                    <FileCheck2 className="mr-2 h-4 w-4" />{" "}
                    {finance.data.summary.finalized ? "View final comparison" : "Review & finalize loading"}{" "}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Finalization takes place on the comparison screen after its required verification checks. This
                    button does not post an invoice.
                  </p>
                </>
              )}
            </TabsContent>
          )}
        </Tabs>
      </CardContent>
    </Card>
  );
}
