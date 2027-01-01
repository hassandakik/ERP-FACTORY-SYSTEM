import { PlainPageTitle } from "@/components/PlainPageTitle";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  pressingTab,
  dailyScanTab,
  groundScanTab,
  historyTab,
  tabHeading,
  STOCK_ENTRY_TABS,
  visibleStockEntryTabs,
  resolveScopedAccess,
} from "./baleEntryTabs";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScanLine, CalendarDays, Target, Cog } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FactoryMobileHeader, FactoryMobileHeaderActions, FactoryMobilePage } from "@/components/ui/factory-mobile";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { LabelPrintSettings } from "@/components/LabelPrintSettings";

import PressingMachineManagement from "./PressingMachineManagement";
import FactoryProductionTargets from "./FactoryProductionTargets";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateFactoryStaffTrackingText } from "@/i18n/factoryStaffTrackingTranslations";

import { StockEntryTab } from "./StockEntryTab";
import { DailyStockSummary } from "./DailyStockSummary";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { canUseFactorySurface } from "@/lib/factoryClientAccess";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export default function BaleStockEntry() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const todayStr = toIsoLocalDate(new Date());
  const [summaryDate] = useState<string>(todayStr);
  const { language } = useApplicationLanguage();
  const tr = (key: Parameters<typeof translateFactoryStaffTrackingText>[0]) =>
    translateFactoryStaffTrackingText(key, language);
  const { data: settings } = useQuery({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const r = await fetch(API.factory.settings.path);
      return r.ok ? r.json() : {};
    },
    staleTime: 60000,
  });

  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const { data: session } = useQuery<AuthMe>({ queryKey: [API.auth.me.path], staleTime: 60000 });
  const { scopedAccess, hiddenTabs } = resolveScopedAccess(myAccess, selectedCompany);

  const showEntry = settings?.stockEntryTabEntryEnabled !== false && !hiddenTabs.includes("hide_tab_stockentry_entry");
  const showHistory =
    settings?.stockEntryTabHistoryEnabled !== false && !hiddenTabs.includes("hide_tab_stockentry_history");
  const showGroundScan = !hiddenTabs.includes("hide_tab_stockentry_ground_scan");
  const showDailyScan = !hiddenTabs.includes("hide_tab_stockentry_daily_scan");
  const showPressingMachines = !hiddenTabs.includes("hide_tab_stockentry_pressing_machines");
  const showProductionTargets = !hiddenTabs.includes("hide_tab_stockentry_production_targets");
  const canReadProductionSession = canUseFactorySurface(scopedAccess, "factory/stock-entry", [
    "hide_tab_stockentry_production_targets",
  ]);
  function resolveSessionAccess() {
    const role = session?.currentRole ?? session?.role;
    const isPressingOnlyWorker =
      !!session &&
      !hasRolePermission(role, "company.privileged") &&
      showPressingMachines &&
      !showEntry &&
      !showHistory &&
      !showGroundScan &&
      !showDailyScan &&
      !showProductionTargets;
    return isPressingOnlyWorker;
  }

  // With pressing as the only granted Stock Entry section, workers should
  // enter directly into the two-button scanner instead of stock KPI/print UI.
  const isPressingOnlyWorker = resolveSessionAccess();

  const visibleTabs = visibleStockEntryTabs(hiddenTabs, { entry: showEntry, history: showHistory });
  // The open tab is in the address, so a link, a refresh and Back return to it.
  const [activeTab, setActiveTab] = useHubQueryState<string>({
    key: "tab",
    allowedValues: visibleTabs,
    knownValues: STOCK_ENTRY_TABS,
    defaultValue: visibleTabs[0] ?? "entry",
    omitDefault: true,
  });
  // Tabs opened so far: the heavy ones are mounted only on demand, and then stay.
  const [openedTabs, setOpenedTabs] = useState<readonly string[]>([]);
  if (!openedTabs.includes(activeTab)) setOpenedTabs([...openedTabs, activeTab]);
  const mountedTabs = new Set(openedTabs);

  // The page still loads today's production session for permitted users
  // (tests/ui/factory-permission-query-gating.test.tsx pins this request).
  useQuery({
    queryKey: companyQueryKey("/api/factory/stock-entry/production-session", selectedCompany?.id, todayStr),
    queryFn: async () => {
      const r = await fetch(`/api/factory/stock-entry/production-session?date=${todayStr}`);
      return r.ok ? r.json() : null;
    },
    staleTime: 30000,
    enabled: Boolean(selectedCompany?.id) && canReadProductionSession,
  });

  if (isPressingOnlyWorker) {
    return (
      <FactoryMobilePage>
        <PressingMachineManagement active />
      </FactoryMobilePage>
    );
  }

  const renderFactoryProductionTargets = () => (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0">
      <TabsList aria-label={t("factory-production.baleStockEntrySections")}>
        {showEntry && (
          <TabsTrigger value="entry" data-testid="tab-stock-entry">
            <ScanLine className="me-1 h-4 w-4" />
            {t("factory-production.stockEntry")}
          </TabsTrigger>
        )}
        {showGroundScan && (
          <TabsTrigger value="ground-scan" data-testid="tab-ground-scan">
            <ScanLine className="me-1 h-4 w-4" />
            {t("factory-production.groundScan")}
          </TabsTrigger>
        )}
        {showDailyScan && (
          <TabsTrigger value="daily-scan" data-testid="tab-daily-scan">
            <CalendarDays className="me-1 h-4 w-4" />
            {t("factory-production.dailyScan")}
          </TabsTrigger>
        )}
        {showPressingMachines && (
          <TabsTrigger value="pressing-machines" data-testid="tab-pressing-machines">
            <Cog className="me-1 h-4 w-4" />
            {t("factory-production.pressingMachines")}
          </TabsTrigger>
        )}
        {showProductionTargets && (
          <TabsTrigger value="production-targets" data-testid="tab-production-targets">
            <Target className="me-1 h-4 w-4" />
            {tr("productionTargets")}
          </TabsTrigger>
        )}
      </TabsList>
      {showEntry && (
        <TabsContent value="entry" className="mt-4 min-w-0">
          <StockEntryTab showHistory={showHistory} onOpenHistory={() => setActiveTab("history")} />
        </TabsContent>
      )}
      {historyTab(showHistory, mountedTabs)}
      {groundScanTab(showGroundScan, mountedTabs)}
      {dailyScanTab(showDailyScan, mountedTabs)}
      {pressingTab(showPressingMachines, mountedTabs, activeTab)}
      {showProductionTargets && (
        <TabsContent value="production-targets" className="mt-4 min-w-0">
          <div className="mx-auto max-w-screen-2xl">
            <FactoryProductionTargets />
          </div>
        </TabsContent>
      )}
    </Tabs>
  );
  return (
    <FactoryMobilePage>
      <FactoryMobileHeader className="rounded-2xl border bg-card p-4 shadow-xs sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
            <ScanLine className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <PlainPageTitle className="wrap-break-word text-lg leading-tight sm:text-xl">
              {activeTab === "pressing-machines"
                ? t("factory-production.pressingMachines")
                : t("factory-production.baleStockEntry")}
            </PlainPageTitle>
            <p className="mt-0.5 wrap-break-word text-sm leading-snug text-muted-foreground">{tabHeading(activeTab)}</p>
          </div>
        </div>
        <FactoryMobileHeaderActions>
          <LabelPrintSettings />
        </FactoryMobileHeaderActions>
      </FactoryMobileHeader>

      <DailyStockSummary date={summaryDate} />
      {renderFactoryProductionTargets()}
    </FactoryMobilePage>
  );
}
