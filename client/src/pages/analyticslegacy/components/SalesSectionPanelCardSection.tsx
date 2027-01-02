import { SURFACE_CLASS } from "@/components/pageLook";
// Extracted from ./SalesSectionPanel.tsx to keep that module under the source-size cap.
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { CustomerOrderAnalyticsTable } from "./CustomerOrderAnalyticsTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

type SalesState = ReturnType<typeof useSalesSectionPanelState>;

export function SalesSectionPanelCardSection(state: SalesState) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { factoryCustomerOrderAnalytics, factoryOrderDestination, factoryOrderIncludeCharges, factoryOrderStatus } =
    state;
  const { setFactoryOrderDestination, setFactoryOrderIncludeCharges, setFactoryOrderPage, setFactoryOrderStatus } =
    state;
  return (
    <Card className={`${SURFACE_CLASS} border-0 p-4 md:p-6`}>
      <div className="flex flex-col gap-3 mb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-lg font-medium">{t("analytics.customerOrder")}</h3>
          <p className="text-sm text-muted-foreground">
            {factoryOrderIncludeCharges ? t("analytics.expandCustomerSee") : t("analytics.expandCustomerSeeEach")}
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
            <SelectTrigger
              className="w-full sm:w-[190px]"
              data-testid="select-factory-order-status"
              aria-label={t("analytics.status")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.all")}</SelectItem>
              <SelectItem value="LOADING">{t("analytics.loadingLabel")}</SelectItem>
              <SelectItem value="VERIFIED">{t("analytics.verified")}</SelectItem>
              <SelectItem value="VERIFIED_FINALIZED">{t("analytics.verifiedFinalized")}</SelectItem>
              <SelectItem value="FINALIZED">{t("analytics.finalized")}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={factoryOrderDestination}
            onValueChange={(value) => {
              setFactoryOrderDestination(value);
              setFactoryOrderPage(1);
            }}
          >
            <SelectTrigger
              className="w-full sm:w-[180px]"
              data-testid="select-factory-order-destination"
              aria-label={t("analytics.destination")}
            >
              <SelectValue placeholder={t("analytics.allDestinations")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.allDestinations")}</SelectItem>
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
            {factoryOrderIncludeCharges ? t("analytics.freightChargesIncluded") : t("analytics.freightCharges")}
          </Button>
        </div>
      </div>

      {state.loadingFactoryCustomerOrders ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : state.factoryCustomerOrderAnalyticsError ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <div className="font-medium text-destructive">{t("analytics.couldNotLoadCustomer")}</div>
          <div className="mt-1 text-muted-foreground">{t("analytics.pleaseRetryNarrow")}</div>
        </div>
      ) : !factoryCustomerOrderAnalytics ? (
        <p className="text-sm text-muted-foreground text-center py-8">{t("analytics.customerOrderAnalytics")}</p>
      ) : (
        <CustomerOrderAnalyticsTable {...state} factoryCustomerOrderAnalytics={factoryCustomerOrderAnalytics} />
      )}
    </Card>
  );
}
