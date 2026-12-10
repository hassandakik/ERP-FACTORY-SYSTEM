import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScanLine, CalendarDays, Factory, Target, Cog } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FactoryMobileHeader, FactoryMobileHeaderActions, FactoryMobilePage } from "@/components/ui/factory-mobile";
import { LabelPrintSettings } from "@/components/LabelPrintSettings";

import StockEntryHistory from "../../stockentryhistory/StockEntryHistory";
import GroundScan from "./GroundScan";
import DailyScan from "./DailyScan";
import PressingMachineManagement from "./PressingMachineManagement";
import FactoryProductionTargets from "./FactoryProductionTargets";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translateFactoryStaffTrackingText } from "@/i18n/factoryStaffTrackingTranslations";
import "../shared/factoryTrackingModern.css";
import "../shared/factoryTrackingSurfaces.css";
import "./baleStockEntryRefresh.css";
import "./baleStockEntryGroundScan.css";
import "./baleStockEntryModern.css";
import "./baleStockEntryDailyScan.css";
import "./stockEntryApprovedDesign.css";

import { StockEntryTab } from "./StockEntryTab";
import { DailyStockSummary } from "./DailyStockSummary";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { canUseFactorySurface } from "@/lib/factoryClientAccess";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
export default function BaleStockEntry() {
  const { selectedCompany } = useCompany();
  const todayStr = toIsoLocalDate(new Date());
  const [summaryDate] = useState<string>(todayStr);
  const { language } = useApplicationLanguage();
  const tr = (key: Parameters<typeof translateFactoryStaffTrackingText>[0]) =>
    translateFactoryStaffTrackingText(key, language);
  // Track which tabs have ever been activated so we only mount heavy components on demand.
  const requestedProductionTargets = new URLSearchParams(window.location.search).get("tab") === "production-targets";
  const [mountedTabs, setMountedTabs] = useState<Set<string>>(
    () => new Set([requestedProductionTargets ? "production-targets" : "entry"])
  );
  const [activeTab, setActiveTab] = useState(requestedProductionTargets ? "production-targets" : "entry");

  const handleTabChange = (tab: string) => setMountedTabs((prev) => (prev.has(tab) ? prev : new Set([...prev, tab])));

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
  const scopedAccess =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true ? myAccess : undefined;
  const hiddenTabs = scopedAccess?.hiddenCostFields ?? [
    "hide_tab_stockentry_entry",
    "hide_tab_stockentry_history",
    "hide_tab_stockentry_ground_scan",
    "hide_tab_stockentry_daily_scan",
    "hide_tab_stockentry_pressing_machines",
    "hide_tab_stockentry_production_targets",
  ];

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
  // With pressing as the only granted Stock Entry section, workers should
  // enter directly into the two-button scanner instead of stock KPI/print UI.
  const role = session?.currentRole ?? session?.role;
  const isPressingOnlyWorker =
    !!session &&
    !["Admin", "Owner", "Developer"].includes(role || "") &&
    showPressingMachines &&
    !showEntry &&
    !showHistory &&
    !showGroundScan &&
    !showDailyScan &&
    !showProductionTargets;

  const defaultTab = showEntry
    ? "entry"
    : showHistory
      ? "history"
      : showGroundScan
        ? "ground-scan"
        : showDailyScan
          ? "daily-scan"
          : showPressingMachines
            ? "pressing-machines"
            : showProductionTargets
              ? "production-targets"
              : "entry";

  const activeTabVisible =
    (activeTab === "entry" && showEntry) ||
    (activeTab === "history" && showHistory) ||
    (activeTab === "ground-scan" && showGroundScan) ||
    (activeTab === "daily-scan" && showDailyScan) ||
    (activeTab === "pressing-machines" && showPressingMachines) ||
    (activeTab === "production-targets" && showProductionTargets);

  useEffect(() => {
    if (activeTabVisible) return;
    setActiveTab(defaultTab);
    setMountedTabs((prev) => (prev.has(defaultTab) ? prev : new Set([...prev, defaultTab])));
  }, [activeTabVisible, defaultTab]);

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

  return (
    <FactoryMobilePage className="bale-entry-refresh bale-stock-entry-modern">
      <FactoryMobileHeader className="bale-entry-header bale-stock-entry-hero">
        <div className="bale-stock-entry-hero-title flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-success-soft-border bg-linear-to-br from-emerald-500/30 to-emerald-600/10">
            <ScanLine className="h-5 w-5 text-success-soft-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="wrap-break-word text-lg font-bold leading-tight sm:text-xl">
              {activeTab === "pressing-machines" ? "Pressing Machines" : "Bale Stock Entry"}
            </h1>
            <p className="mt-0.5 wrap-break-word text-sm leading-snug text-muted-foreground">
              {activeTab === "pressing-machines"
                ? "Scan and record bale production from pressing machines"
                : "Scan and record bale production"}
            </p>
          </div>
        </div>
        <FactoryMobileHeaderActions>
          <LabelPrintSettings />
          <span
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-success-soft-border bg-success-soft px-3 py-2 text-xs font-bold tracking-widest text-success-soft-foreground"
            data-testid="badge-stock-entry"
          >
            <Factory className="h-3.5 w-3.5" />
            STOCK ENTRY
          </span>
        </FactoryMobileHeaderActions>
        <div className="bale-stock-entry-hero-art" aria-hidden="true">
          <Factory />
        </div>
      </FactoryMobileHeader>

      <DailyStockSummary date={summaryDate} />

      <Tabs
        value={activeTab}
        onValueChange={(tab) => {
          setActiveTab(tab);
          handleTabChange(tab);
        }}
        className="min-w-0"
      >
        <div className="erp-mobile-scroll-tabs pb-1">
          <TabsList
            aria-label="Bale stock entry sections"
            className="bale-entry-tabs-list bale-stock-entry-tabs w-max min-w-full sm:min-w-0 sm:w-fit"
          >
            {showEntry && (
              <TabsTrigger value="entry" data-testid="tab-stock-entry" className="bale-entry-tab">
                <ScanLine className="me-1 h-4 w-4" />
                Stock Entry
              </TabsTrigger>
            )}
            {showGroundScan && (
              <TabsTrigger value="ground-scan" data-testid="tab-ground-scan" className="bale-entry-tab">
                <ScanLine className="me-1 h-4 w-4" />
                Ground Scan
              </TabsTrigger>
            )}
            {showDailyScan && (
              <TabsTrigger value="daily-scan" data-testid="tab-daily-scan" className="bale-entry-tab">
                <CalendarDays className="me-1 h-4 w-4" />
                Daily Scan
              </TabsTrigger>
            )}
            {showPressingMachines && (
              <TabsTrigger value="pressing-machines" data-testid="tab-pressing-machines" className="bale-entry-tab">
                <Cog className="me-1 h-4 w-4" />
                Pressing Machines
              </TabsTrigger>
            )}
            {showProductionTargets && (
              <TabsTrigger value="production-targets" data-testid="tab-production-targets" className="bale-entry-tab">
                <Target className="me-1 h-4 w-4" />
                {tr("productionTargets")}
              </TabsTrigger>
            )}
          </TabsList>
        </div>
        {showEntry && (
          <TabsContent value="entry" className="mt-4 min-w-0">
            <StockEntryTab
              showHistory={showHistory}
              onOpenHistory={() => {
                setActiveTab("history");
                handleTabChange("history");
              }}
            />
          </TabsContent>
        )}
        {showHistory && (
          <TabsContent value="history" className="mt-0 min-w-0 p-0">
            {mountedTabs.has("history") && <StockEntryHistory />}
          </TabsContent>
        )}
        {showGroundScan && (
          <TabsContent value="ground-scan" className="mt-0 min-w-0 p-0">
            {mountedTabs.has("ground-scan") && <GroundScan />}
          </TabsContent>
        )}
        {showDailyScan && (
          <TabsContent value="daily-scan" className="mt-0 min-w-0 p-0">
            {mountedTabs.has("daily-scan") && <DailyScan />}
          </TabsContent>
        )}
        {showPressingMachines && (
          <TabsContent value="pressing-machines" className="mt-4 min-w-0">
            {mountedTabs.has("pressing-machines") && (
              <PressingMachineManagement active={activeTab === "pressing-machines"} />
            )}
          </TabsContent>
        )}
        {showProductionTargets && (
          <TabsContent value="production-targets" className="mt-0 min-w-0 p-0">
            <div className="factory-tracking-modern factory-tracking-production">
              <FactoryProductionTargets />
            </div>
          </TabsContent>
        )}
      </Tabs>
    </FactoryMobilePage>
  );
}
