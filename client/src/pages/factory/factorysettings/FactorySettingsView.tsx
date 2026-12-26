import type { ReactNode } from "react";
import { BalePrefixCard } from "./BalePrefixCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { SectionSaveBar } from "@/components/SectionSaveBar";
import { Switch } from "@/components/ui/switch";
import type { FactorySettingsData } from "./types";
import { FactorySettingsAdminTools } from "./FactorySettingsAdminTools";
import { FactorySettingsDeviceCards } from "./FactorySettingsDeviceCards";
import { RecalculateBaleCostsCard } from "./components/RecalculateBaleCostsCard";
import { DeveloperChristmasModePanel } from "@/pages/settings/DeveloperChristmasModePanel";
import { FactorySettingsCostConfigCard, type Props } from "./FactorySettingsCostAndAttendanceCards";
import { FactorySettingsWaGroupCards } from "./FactorySettingsWaGroupCards";
import { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";
import { FactorySettingsEnableAllButton } from "./FactorySettingsEnableAllButton";
import { FactorySettingsLabelBannersCard } from "./FactorySettingsLabelBannersCard";
import { FactorySettingsProductImagesCard } from "./FactorySettingsProductImagesCard";
import { FactorySettingsOfflineModeCard } from "./FactorySettingsOfflineModeCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function FactorySettingsView(props: Props) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const factorySettingsViewBindings = useFactorySettingsViewBindings(props);
  const {
    handleEnableAll,
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    loadError,
    retryLoad,
    model,
    mutation,
    navigate,
    settings,
  } = factorySettingsViewBindings;

  if (isLoading) {
    return (
      <LoadingState title={t("factory-setup.loadingFactorySettings")} className="py-12" data-testid="loading-spinner" />
    );
  }

  // Saving defaults over settings that could not be read would reset them for every user.
  if (loadError) {
    return (
      <ErrorState
        title={t("factory-setup.couldNotLoadFactory")}
        description={loadError.message}
        action={<Button onClick={retryLoad}>{t("factory-setup.tryAgain")}</Button>}
        data-testid="factory-settings-error"
      />
    );
  }

  const toggleItem = (label: string, key: keyof FactorySettingsData) => (
    <div className="flex items-center justify-between gap-4 py-3" key={key} data-testid={`toggle-row-${key}`}>
      <Label htmlFor={key} className="text-sm font-medium cursor-pointer">
        {label}
      </Label>
      <Switch
        id={key}
        checked={!!settings[key]}
        onCheckedChange={() => handleToggle(key)}
        data-testid={`switch-${key}`}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <FactorySettingsEnableAllButton handleEnableAll={handleEnableAll} mutation={mutation} />

      <DeveloperChristmasModePanel />

      <BalePrefixCard model={model} />

      <FactorySettingsDeviceCards />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-production">{t("factory-setup.productionIntelligence")}</CardTitle>
            <CardDescription>{t("factory-setup.coreProductionMonitoringAnd")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.dashboard"), "dashboardEnabled")}
            {toggleItem(t("factory-setup.kpis"), "kpisEnabled")}
            {toggleItem(t("factory-setup.wasteTracking"), "wasteTrackingEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-financial">{t("factory-setup.financialIntelligence")}</CardTitle>
            <CardDescription>{t("factory-setup.profitabilityAndCashFlow")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.profitabilityEngine"), "profitabilityEnabled")}
            {toggleItem(t("factory-setup.cashFlow"), "cashflowEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-supply-chain">{t("factory-setup.supplyChain")}</CardTitle>
            <CardDescription>{t("factory-setup.supplierManagementOptimization")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.supplierScoring"), "supplierScoringEnabled")}
            {toggleItem(t("factory-setup.mixOptimizer"), "mixOptimizerEnabled")}
            {toggleItem(t("factory-setup.traceability"), "traceabilityEnabled")}
            {toggleItem(t("factory-setup.balePhotos"), "balePhotosEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-operations">{t("factory-setup.operations")}</CardTitle>
            <CardDescription>{t("factory-setup.alertsAndAccessControl")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.alertsSystem"), "alertsEnabled")}
            {toggleItem(t("factory-setup.rolesPermissions"), "rolesEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-reports">{t("factory-setup.reports")}</CardTitle>
            <CardDescription>{t("factory-setup.toggleReportPagesOn")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.netProfit"), "netProfitEnabled")}
            {toggleItem(t("factory-setup.productionSummary"), "productionSummaryEnabled")}
            {toggleItem(t("factory-setup.supplierReport"), "supplierReportEnabled")}
            {toggleItem(t("factory-setup.supplierStatement"), "supplierStatementEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-pages">{t("factory-setup.pageVisibility")}</CardTitle>
            <CardDescription>{t("factory-setup.showOrHideEntire")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">{toggleItem(t("factory-setup.daybook"), "daybookEnabled")}</CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-tabs">{t("factory-setup.pageTabs")}</CardTitle>
            <CardDescription>{t("factory-setup.disableTabsYouDon")}</CardDescription>
          </CardHeader>
          <WorkersHubSection toggleItem={toggleItem} />
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-display">{t("factory-setup.displayOptions")}</CardTitle>
            <CardDescription>{t("factory-setup.controlWhatPricesAnd")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem(t("factory-setup.hideSellingPrice"), "hideSellingPrice")}
            {toggleItem(t("factory-setup.hideAccountingCosts"), "hideAvgCost")}
          </CardContent>
        </Card>

        <FactorySettingsCostConfigCard handleNumberChange={handleNumberChange} settings={settings} />
      </div>

      {/* One save for the feature switches and cost defaults above: they are one settings record. */}
      <SectionSaveBar
        isDirty={isDirty}
        isSaving={mutation.isPending}
        onSave={handleSave}
        onReset={handleReset}
        className="sticky bottom-0 z-10 -mt-3 rounded-b-md bg-background pb-3"
        data-testid="factory-settings-save"
      />

      <FactorySettingsAdminTools model={model} />

      <FactorySettingsLabelBannersCard navigate={navigate} />

      <FactorySettingsProductImagesCard navigate={navigate} />

      <FactorySettingsWaGroupCards />

      <FactorySettingsOfflineModeCard />

      <RecalculateBaleCostsCard />
    </div>
  );
}

function WorkersHubSection({
  toggleItem,
}: {
  toggleItem: (label: string, key: keyof FactorySettingsData) => ReactNode;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <CardContent className="divide-y">
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.workersHub")}
      </p>
      {toggleItem(t("factory-setup.payrollTab"), "workersTabPayrollEnabled")}
      {toggleItem(t("factory-setup.attendanceTab"), "workersTabAttendanceEnabled")}
      {toggleItem(t("factory-setup.reportTab"), "workersTabReportEnabled")}
      {toggleItem(t("factory-setup.advancesTab"), "workersTabAdvancesEnabled")}
      {toggleItem(t("factory-setup.bonusesTab"), "workersTabBonusesEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.balesHub")}
      </p>
      {toggleItem(t("factory-setup.barcodeLookupTab"), "balesTabBarcodeEnabled")}
      {toggleItem(t("factory-setup.removeFromStockTab"), "balesTabRemoveEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.loadingsHub")}
      </p>
      {toggleItem(t("factory-setup.pendingLoadingsTab"), "loadingsTabPendingEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.stockEntry")}
      </p>
      {toggleItem(t("factory-setup.stockEntryTab"), "stockEntryTabEntryEnabled")}
      {toggleItem(t("factory-setup.stockEntryHistoryTab"), "stockEntryTabHistoryEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.advances")}
      </p>
      {toggleItem(t("factory-setup.repaymentsTab"), "advancesTabRepaymentsEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.kpis")}
      </p>
      {toggleItem(t("factory-setup.workerPerformanceTab"), "kpisTabWorkerPerformanceEnabled")}
      {toggleItem(t("factory-setup.mixEfficiencyTab"), "kpisTabMixEfficiencyEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.payroll")}
      </p>
      {toggleItem(t("factory-setup.workerMasterTab"), "payrollTabWorkerMasterEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.profitability")}
      </p>
      {toggleItem(t("factory-setup.containerProfitabilityTab"), "profitabilityTabContainersEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.workersList")}
      </p>
      {toggleItem(t("factory-setup.categoriesTab"), "workersTabCategoriesEnabled")}
      <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
        {t("factory-setup.workerProfile")}
      </p>
      {toggleItem(t("factory-setup.statementTab"), "workerDetailTabStatementEnabled")}
      {toggleItem(t("factory-setup.advancesTab"), "workerDetailTabAdvancesEnabled")}
      {toggleItem(t("factory-setup.balesTab"), "workerDetailTabBalesEnabled")}
      {toggleItem(t("factory-setup.documentsTab"), "workerDetailTabDocumentsEnabled")}
    </CardContent>
  );
}
