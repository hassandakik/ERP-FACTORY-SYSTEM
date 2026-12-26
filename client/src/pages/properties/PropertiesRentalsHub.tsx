import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { ArrowLeftRight } from "lucide-react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import type { AuthMe } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import {
  canUsePropertiesCapability,
  PROPERTIES_RENTAL_TABS,
  type PropertiesRentalTab,
} from "@/properties/config/propertiesNavigation";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/page-state";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { RentalsHub } from "./RentalsHub";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog, propertiesText } from "@/i18n/catalog/properties";
// Each rentals tab owns independent data, calendars and report components.
const PropertiesRentalWarehouses = lazy(() => import("./PropertiesRentalWarehouses"));
const PropertiesRentalShops = lazy(() => import("./PropertiesRentalShops"));
const PropertiesRentalPayments = lazy(() => import("./PropertiesRentalPayments"));

type HubTab = PropertiesRentalTab;
const RENTAL_TABS: HubTab[] = PROPERTIES_RENTAL_TABS.map((item) => item.value);
const TAB_LOADING_TITLES: Record<HubTab, string> = {
  get warehouses() {
    return propertiesText("properties.loadingWarehouses");
  },
  get shops() {
    return propertiesText("properties.loadingShops");
  },
  get payments() {
    return propertiesText("properties.loadingRentalPayments");
  },
};

export default function PropertiesRentalsHub() {
  const { t } = useModuleTranslation(propertiesCatalog);
  const { data: user } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const { selectedCompany } = useCompany();
  // Visibility only; the server continues to authorize transfer writes.
  const isDeveloper = canUsePropertiesCapability("developer", user, selectedCompany);
  const [tab, setTab] = useHubQueryState<HubTab>({
    key: "tab",
    allowedValues: RENTAL_TABS,
    defaultValue: "warehouses",
    omitDefault: true,
  });

  return (
    <RentalsHub
      module="PROPERTIES"
      value={tab}
      onValueChange={setTab}
      tools={
        isDeveloper ? (
          <nav aria-label={t("properties.rentalManagementTools")}>
            <Button asChild variant="outline" size="sm">
              <Link href="/properties/transfer" data-testid="link-properties-rentals-transfer">
                <ArrowLeftRight className="me-2 h-4 w-4" aria-hidden="true" />
                {t("properties.cashTransfer")}
              </Link>
            </Button>
          </nav>
        ) : undefined
      }
    >
      <Suspense fallback={<LoadingState title={TAB_LOADING_TITLES[tab]} />}>
        {tab === "warehouses" ? (
          <PropertiesRentalWarehouses />
        ) : tab === "shops" ? (
          <PropertiesRentalShops />
        ) : (
          <PropertiesRentalPayments />
        )}
      </Suspense>
    </RentalsHub>
  );
}
