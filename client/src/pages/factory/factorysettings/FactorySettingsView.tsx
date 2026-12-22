import { FactoryMachineAttendanceCard } from "../factoryattendance/machine/FactoryMachineAttendanceCard";
import { BalePrefixCard } from "./BalePrefixCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { LoadingState } from "@/components/ui/page-state";
import { SectionSaveBar } from "@/components/SectionSaveBar";
import { Switch } from "@/components/ui/switch";
import type { FactorySettingsData } from "./types";
import { FactorySettingsAdminTools } from "./FactorySettingsAdminTools";
import { FactoryAttendanceDevicesCard } from "./FactoryAttendanceDevicesCard";
import { AutomaticPriorityPrintingCard } from "./AutomaticPriorityPrintingCard";
import { RecalculateBaleCostsCard } from "./components/RecalculateBaleCostsCard";
import { DeveloperChristmasModePanel } from "@/pages/settings/DeveloperChristmasModePanel";
import {
  FactorySettingsCostConfigCard,
  FactorySettingsAttendanceWaGroupCard,
  type Props,
} from "./FactorySettingsCostAndAttendanceCards";
import { FactorySettingsWeeklyReportWaGroupCard } from "./FactorySettingsWaGroupCards";
import { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";
import { FactorySettingsEnableAllButton } from "./FactorySettingsEnableAllButton";
import { FactorySettingsLabelBannersCard } from "./FactorySettingsLabelBannersCard";
import { FactorySettingsProductImagesCard } from "./FactorySettingsProductImagesCard";
import { FactorySettingsProductionWaGroupPanel } from "./FactorySettingsProductionWaGroupPanel";
import { FactorySettingsOfflineModeCard } from "./FactorySettingsOfflineModeCard";

export function FactorySettingsView(props: Props) {
  const factorySettingsViewBindings = useFactorySettingsViewBindings(props);
  const {
    attendanceWaChats,
    attendanceWaChatsLoading,
    attendanceWaGroupId,
    attendanceWaPickerOpen,
    attendanceWaSearch,
    filteredAttendanceWaChats,
    filteredWaChats,
    filteredWeeklyWaChats,
    handleEnableAll,
    handleNumberChange,
    handleReset,
    handleSave,
    handleToggle,
    isDirty,
    isLoading,
    model,
    mutation,
    navigate,
    prodWaGroupId,
    prodWaPickerOpen,
    prodWaSearch,
    saveAttendanceWaGroupMutation,
    saveProdWaGroupMutation,
    saveWeeklyWaGroupMutation,
    setAttendanceWaGroupId,
    setAttendanceWaPickerOpen,
    setAttendanceWaSearch,
    setProdWaGroupId,
    setProdWaPickerOpen,
    setProdWaSearch,
    setWeeklyWaGroupId,
    setWeeklyWaPickerOpen,
    setWeeklyWaSearch,
    settings,
    waChats,
    waChatsLoading,
    weeklyWaChats,
    weeklyWaChatsLoading,
    weeklyWaGroupId,
    weeklyWaPickerOpen,
    weeklyWaSearch,
  } = factorySettingsViewBindings;

  if (isLoading) {
    return <LoadingState title="Loading factory settings..." className="py-12" data-testid="loading-spinner" />;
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

      <AutomaticPriorityPrintingCard />

      <FactoryAttendanceDevicesCard />

      <FactoryMachineAttendanceCard />

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-production">Production Intelligence</CardTitle>
            <CardDescription>Core production monitoring and analytics</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Dashboard", "dashboardEnabled")}
            {toggleItem("KPIs", "kpisEnabled")}
            {toggleItem("Waste Tracking", "wasteTrackingEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-financial">Financial Intelligence</CardTitle>
            <CardDescription>Profitability and cash flow analysis</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Profitability Engine", "profitabilityEnabled")}
            {toggleItem("Cash Flow", "cashflowEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-supply-chain">Supply Chain</CardTitle>
            <CardDescription>Supplier management, optimization, and traceability</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Supplier Scoring", "supplierScoringEnabled")}
            {toggleItem("Mix Optimizer", "mixOptimizerEnabled")}
            {toggleItem("Traceability", "traceabilityEnabled")}
            {toggleItem("Bale Photos", "balePhotosEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-operations">Operations</CardTitle>
            <CardDescription>Alerts and access control</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Alerts System", "alertsEnabled")}
            {toggleItem("Roles & Permissions", "rolesEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-reports">Reports</CardTitle>
            <CardDescription>Toggle report pages on or off for all users</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Net Profit", "netProfitEnabled")}
            {toggleItem("Production Summary", "productionSummaryEnabled")}
            {toggleItem("Supplier Report", "supplierReportEnabled")}
            {toggleItem("Supplier Statement", "supplierStatementEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-pages">Page Visibility</CardTitle>
            <CardDescription>Show or hide entire pages for all users</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">{toggleItem("Daybook", "daybookEnabled")}</CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-tabs">Page Tabs</CardTitle>
            <CardDescription>Disable tabs you don't use — they will be hidden from all users</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Workers Hub</p>
            {toggleItem("Payroll tab", "workersTabPayrollEnabled")}
            {toggleItem("Attendance tab", "workersTabAttendanceEnabled")}
            {toggleItem("Report tab", "workersTabReportEnabled")}
            {toggleItem("Advances tab", "workersTabAdvancesEnabled")}
            {toggleItem("Bonuses tab", "workersTabBonusesEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Bales Hub</p>
            {toggleItem("Barcode Lookup tab", "balesTabBarcodeEnabled")}
            {toggleItem("Remove from Stock tab", "balesTabRemoveEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Loadings Hub</p>
            {toggleItem("Pending Loadings tab", "loadingsTabPendingEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Stock Entry</p>
            {toggleItem("Stock Entry tab", "stockEntryTabEntryEnabled")}
            {toggleItem("Stock Entry History tab", "stockEntryTabHistoryEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Advances</p>
            {toggleItem("Repayments tab", "advancesTabRepaymentsEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">KPIs</p>
            {toggleItem("Worker Performance tab", "kpisTabWorkerPerformanceEnabled")}
            {toggleItem("Mix Efficiency tab", "kpisTabMixEfficiencyEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Payroll</p>
            {toggleItem("Worker Master tab", "payrollTabWorkerMasterEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Profitability</p>
            {toggleItem("Container Profitability tab", "profitabilityTabContainersEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">Workers List</p>
            {toggleItem("Categories tab", "workersTabCategoriesEnabled")}
            <p className="text-xs text-muted-foreground pt-3 pb-1 font-medium uppercase tracking-wide">
              Worker Profile
            </p>
            {toggleItem("Statement tab", "workerDetailTabStatementEnabled")}
            {toggleItem("Advances tab", "workerDetailTabAdvancesEnabled")}
            {toggleItem("Bales tab", "workerDetailTabBalesEnabled")}
            {toggleItem("Documents tab", "workerDetailTabDocumentsEnabled")}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle data-testid="text-section-display">Display Options</CardTitle>
            <CardDescription>Control what prices and values are visible to users</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {toggleItem("Hide Selling Price", "hideSellingPrice")}
            {toggleItem("Hide Accounting Costs", "hideAvgCost")}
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

      <FactorySettingsProductionWaGroupPanel
        filteredWaChats={filteredWaChats}
        prodWaGroupId={prodWaGroupId}
        prodWaPickerOpen={prodWaPickerOpen}
        prodWaSearch={prodWaSearch}
        saveProdWaGroupMutation={saveProdWaGroupMutation}
        setProdWaGroupId={setProdWaGroupId}
        setProdWaPickerOpen={setProdWaPickerOpen}
        setProdWaSearch={setProdWaSearch}
        waChats={waChats}
        waChatsLoading={waChatsLoading}
      />

      <FactorySettingsAttendanceWaGroupCard
        attendanceWaChats={attendanceWaChats}
        attendanceWaChatsLoading={attendanceWaChatsLoading}
        attendanceWaGroupId={attendanceWaGroupId}
        attendanceWaPickerOpen={attendanceWaPickerOpen}
        attendanceWaSearch={attendanceWaSearch}
        filteredAttendanceWaChats={filteredAttendanceWaChats}
        saveAttendanceWaGroupMutation={saveAttendanceWaGroupMutation}
        setAttendanceWaGroupId={setAttendanceWaGroupId}
        setAttendanceWaPickerOpen={setAttendanceWaPickerOpen}
        setAttendanceWaSearch={setAttendanceWaSearch}
      />

      <FactorySettingsWeeklyReportWaGroupCard
        filteredWeeklyWaChats={filteredWeeklyWaChats}
        saveWeeklyWaGroupMutation={saveWeeklyWaGroupMutation}
        setWeeklyWaGroupId={setWeeklyWaGroupId}
        setWeeklyWaPickerOpen={setWeeklyWaPickerOpen}
        setWeeklyWaSearch={setWeeklyWaSearch}
        weeklyWaChats={weeklyWaChats}
        weeklyWaChatsLoading={weeklyWaChatsLoading}
        weeklyWaGroupId={weeklyWaGroupId}
        weeklyWaPickerOpen={weeklyWaPickerOpen}
        weeklyWaSearch={weeklyWaSearch}
      />

      <FactorySettingsOfflineModeCard />

      <RecalculateBaleCostsCard />
    </div>
  );
}
