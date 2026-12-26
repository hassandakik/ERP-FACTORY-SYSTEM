import { Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Truck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { trackingHubTabImports } from "./trackingHubTabImports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { trackingHubCatalog } from "@/i18n/catalog/tracking-hub";

const TrackingContainersTab = lazy(trackingHubTabImports["containers-otw"]);
const GITMockup = lazy(trackingHubTabImports["git-tracking"]);
const TransporterStatement = lazy(trackingHubTabImports["transporter-statement"]);

const TAB_VALUES = ["containers-otw", "git-tracking", "transporter-statement"] as const;
type TrackingSection = (typeof TAB_VALUES)[number];

function TabFallback() {
  return (
    <div className="p-4 space-y-3">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function TrackingHub() {
  const { t } = useModuleTranslation(trackingHubCatalog);
  const [activeTab, setTab] = useHubQueryState({
    key: "section",
    legacyQueryKey: "tab",
    allowedValues: TAB_VALUES,
    defaultValue: "containers-otw",
    clearKeys: ["tab"],
  });

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      <div className="shrink-0 px-3 pt-2 sm:px-4">
        <PageHeader
          title={t("tracking-hub.tracking")}
          subtitle={t("tracking-hub.containersShipmentsAndOffload")}
          icon={<Truck className="h-5 w-5" aria-hidden="true" />}
        />
      </div>

      <div className="flex-1 overflow-hidden flex flex-col pb-4 sm:px-4">
        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value !== activeTab) setTab(value as TrackingSection);
          }}
          className="flex flex-col flex-1 overflow-hidden"
        >
          <TabsList className="mt-3 mb-2 shrink-0 px-3 sm:px-0" aria-label={t("tracking-hub.trackingSections")}>
            <TabsTrigger value="containers-otw" data-testid="tab-tracking-containers-otw">
              {t("tracking-hub.containersOtw")}
            </TabsTrigger>
            <TabsTrigger value="git-tracking" data-testid="tab-tracking-git">
              {t("tracking-hub.gitTracking")}
            </TabsTrigger>
            <TabsTrigger value="transporter-statement" data-testid="tab-tracking-transporter-statement">
              {t("tracking-hub.transporterStatement")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="containers-otw" className="flex-1 overflow-hidden m-0 p-0">
            <Suspense fallback={<TabFallback />}>
              <TrackingContainersTab />
            </Suspense>
          </TabsContent>

          <TabsContent value="git-tracking" className="flex-1 overflow-hidden m-0 p-0">
            <Suspense fallback={<TabFallback />}>
              <GITMockup embedded />
            </Suspense>
          </TabsContent>

          <TabsContent value="transporter-statement" className="flex-1 overflow-hidden m-0 p-0 pt-3">
            <Suspense fallback={<TabFallback />}>
              <TransporterStatement embedded />
            </Suspense>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
