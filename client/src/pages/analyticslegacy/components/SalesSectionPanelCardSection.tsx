// Extracted from ./SalesSectionPanel.tsx to keep that module under the source-size cap.
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { SalesSectionPanelCardSectionSection1 } from "./SalesSectionPanelCardSectionSection1";

export function SalesSectionPanelCardSection({
  expandedOrderCustomers,
  factoryCustomerOrderAnalytics,
  factoryCustomerOrderAnalyticsError,
  factoryOrderDestination,
  factoryOrderIncludeCharges,
  factoryOrderPage,
  factoryOrderStatus,
  formatAmount,
  formatDisplayDate,
  loadingFactoryCustomerOrders,
  navigate,
  setFactoryOrderDestination,
  setFactoryOrderIncludeCharges,
  setFactoryOrderPage,
  setFactoryOrderStatus,
  toggleOrderCustomer,
}: Pick<
  ReturnType<typeof useSalesSectionPanelState>,
  | "expandedOrderCustomers"
  | "factoryCustomerOrderAnalytics"
  | "factoryCustomerOrderAnalyticsError"
  | "factoryOrderDestination"
  | "factoryOrderIncludeCharges"
  | "factoryOrderPage"
  | "factoryOrderStatus"
  | "formatAmount"
  | "formatDisplayDate"
  | "loadingFactoryCustomerOrders"
  | "navigate"
  | "setFactoryOrderDestination"
  | "setFactoryOrderIncludeCharges"
  | "setFactoryOrderPage"
  | "setFactoryOrderStatus"
  | "toggleOrderCustomer"
>) {
  return (
    <Card className="p-4 md:p-6">
      <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-medium">Customer Order Analytics</h3>
          <p className="text-sm text-muted-foreground">
            {factoryOrderIncludeCharges
              ? "Expand a customer to see each loading, verified or finalized invoice. Totals below include freight and extra charges."
              : "Expand a customer to see each loading, verified or finalized invoice. Totals below exclude freight and extra charges."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={factoryOrderStatus}
            onValueChange={(value) => {
              setFactoryOrderStatus(value);
              setFactoryOrderPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-[190px]" data-testid="select-factory-order-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="LOADING">Loading</SelectItem>
              <SelectItem value="VERIFIED">Verified</SelectItem>
              <SelectItem value="VERIFIED_FINALIZED">Verified + Finalized</SelectItem>
              <SelectItem value="FINALIZED">Finalized</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={factoryOrderDestination}
            onValueChange={(value) => {
              setFactoryOrderDestination(value);
              setFactoryOrderPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-[180px]" data-testid="select-factory-order-destination">
              <SelectValue placeholder="All destinations" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All destinations</SelectItem>
              {(factoryCustomerOrderAnalytics?.destinations ?? []).map((destination) => (
                <SelectItem key={destination} value={destination}>
                  {destination}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant={factoryOrderIncludeCharges ? "default" : "outline"}
            size="sm"
            className="shrink-0"
            onClick={() => {
              setFactoryOrderIncludeCharges((current) => !current);
              setFactoryOrderPage(1);
            }}
            data-testid="button-toggle-factory-order-charges"
          >
            {factoryOrderIncludeCharges ? "Freight + Charges: Included" : "Freight + Charges: Excluded"}
          </Button>
        </div>
      </div>

      {loadingFactoryCustomerOrders ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : factoryCustomerOrderAnalyticsError ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <div className="font-medium text-destructive">Could not load customer order analytics</div>
          <div className="mt-1 text-muted-foreground">
            Please retry or narrow the date range. The rest of Analytics is still available.
          </div>
        </div>
      ) : !factoryCustomerOrderAnalytics ? (
        <p className="text-sm text-muted-foreground text-center py-8">Customer order analytics are unavailable</p>
      ) : (
        <SalesSectionPanelCardSectionSection1
          factoryCustomerOrderAnalytics={factoryCustomerOrderAnalytics}
          factoryOrderIncludeCharges={factoryOrderIncludeCharges}
          formatAmount={formatAmount}
          expandedOrderCustomers={expandedOrderCustomers}
          toggleOrderCustomer={toggleOrderCustomer}
          formatDisplayDate={formatDisplayDate}
          navigate={navigate}
          setFactoryOrderPage={setFactoryOrderPage}
          factoryOrderPage={factoryOrderPage}
        />
      )}
    </Card>
  );
}
