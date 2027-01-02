import { SURFACE_CLASS } from "@/components/pageLook";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./SpReports.tsx to keep that module under the source-size cap.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BarChart3, FileSpreadsheet } from "lucide-react";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useSpReportsState, type ReportTab } from "./useSpReportsState";
import { SpReportsTabsSectionTabsContent } from "./SpReportsTabsSectionTabsContent";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

export function SpReportsTabsSection({
  accounts,
  completeMonth,
  developerCorrection,
  endDate,
  exportCashAccountId,
  exportFrom,
  exportLocationId,
  exportTo,
  exporting,
  exportingV2,
  handleExportSalesForm,
  handleExportSalesFormV2,
  isDeveloper,
  locations,
  profit,
  profitLoading,
  recordChanges,
  selectedCompany,
  setCorrectedProfit,
  setCorrectionReason,
  setEditProfitOpen,
  setEndDate,
  setExportCashAccountId,
  setExportFrom,
  setExportLocationId,
  setExportTo,
  setStartDate,
  setTab,
  splits,
  splitsLoading,
  startDate,
  tab,
}: Pick<
  ReturnType<typeof useSpReportsState>,
  | "accounts"
  | "completeMonth"
  | "developerCorrection"
  | "endDate"
  | "exportCashAccountId"
  | "exportFrom"
  | "exportLocationId"
  | "exportTo"
  | "exporting"
  | "exportingV2"
  | "handleExportSalesForm"
  | "handleExportSalesFormV2"
  | "isDeveloper"
  | "locations"
  | "profit"
  | "profitLoading"
  | "recordChanges"
  | "selectedCompany"
  | "setCorrectedProfit"
  | "setCorrectionReason"
  | "setEditProfitOpen"
  | "setEndDate"
  | "setExportCashAccountId"
  | "setExportFrom"
  | "setExportLocationId"
  | "setExportTo"
  | "setStartDate"
  | "setTab"
  | "splits"
  | "splitsLoading"
  | "startDate"
  | "tab"
>) {
  const { t } = useModuleTranslation(spCatalog);
  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as ReportTab)}>
      <TabsList data-testid="tabs-sp-reports" aria-label={t("sp.supplierPartnerReports")}>
        <TabsTrigger value="profit" data-testid="tab-sp-profit">
          <BarChart3 className="h-3.5 w-3.5 me-1.5" /> {t("sp.profitLoss")}
        </TabsTrigger>
        <TabsTrigger value="sales-form" data-testid="tab-sp-salesform">
          <FileSpreadsheet className="h-3.5 w-3.5 me-1.5" /> {t("sp.salesForm")}
        </TabsTrigger>
      </TabsList>

      <SpReportsTabsSectionTabsContent
        completeMonth={completeMonth}
        developerCorrection={developerCorrection}
        endDate={endDate}
        isDeveloper={isDeveloper}
        profit={profit}
        profitLoading={profitLoading}
        recordChanges={recordChanges}
        selectedCompany={selectedCompany}
        setCorrectedProfit={setCorrectedProfit}
        setCorrectionReason={setCorrectionReason}
        setEditProfitOpen={setEditProfitOpen}
        setEndDate={setEndDate}
        setStartDate={setStartDate}
        splits={splits}
        splitsLoading={splitsLoading}
        startDate={startDate}
      />

      <TabsContent value="sales-form" className="mt-4">
        <Card className={`${SURFACE_CLASS} border-0`}>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">{t("sp.exportSalesFormExcel")}</CardTitle>
            <CardDescription className="text-xs">{t("sp.downloadsTheSameWorkbook")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-end gap-3 flex-wrap">
              <BrowseRangeNavigation
                from={exportFrom}
                to={exportTo}
                onChange={(from, to) => {
                  setExportFrom(from);
                  setExportTo(to);
                }}
                scopeKey="sp-export"
              >
                <div className="flex min-w-0 flex-wrap items-end gap-2">
                  <ExportDate side="from" value={exportFrom} onChange={setExportFrom} />
                  <ExportDate side="to" value={exportTo} onChange={setExportTo} />
                </div>
              </BrowseRangeNavigation>
              <div className="min-w-40">
                <label htmlFor="sp-export-location" className="text-xs text-muted-foreground">
                  {t("sp.locationOptional")}
                </label>
                <Select
                  value={exportLocationId}
                  onValueChange={setExportLocationId}
                  data-testid="select-sp-export-location"
                >
                  <SelectTrigger
                    id="sp-export-location"
                    className="mt-1"
                    data-testid="select-sp-export-location-trigger"
                  >
                    <SelectValue placeholder={t("sp.allLocations")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("sp.allLocations")}</SelectItem>
                    {locations.map((l) => (
                      <SelectItem key={l.id} value={String(l.id)} data-testid={`option-location-${l.id}`}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-48">
                <label className="text-xs text-muted-foreground">{t("sp.openingCashAccount")}</label>
                <UnifiedAccountPicker
                  options={[
                    { value: "none", name: t("sp.noAccountManualEntry") },
                    ...accounts.map((a) => ({ value: String(a.id), name: a.name })),
                  ]}
                  value={exportCashAccountId}
                  onChange={setExportCashAccountId}
                  placeholder={t("sp.gcSalesCash")}
                  testId={"select-sp-export-cash-account"}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <ExportButton
                kind="excel"
                label={t("sp.exportExcelTemplateForm")}
                busy={exporting}
                onClick={voidAsync(handleExportSalesForm)}
                disabled={exporting || exportingV2 || !exportFrom || !exportTo}
                variant="outline"
                data-testid="button-sp-export-sales-form"
              />
              <ExportButton
                kind="excel"
                label={t("sp.exportExcelSystemSales")}
                busy={exportingV2}
                onClick={voidAsync(handleExportSalesFormV2)}
                disabled={exporting || exportingV2 || !exportFrom || !exportTo}
                variant="default"
                data-testid="button-sp-export-sales-form-v2"
              />
            </div>

            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{t("sp.exportExcelTemplateForm")}</span>{" "}
                {t("sp.fillsTheOriginalSupplier")}
              </p>
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{t("sp.exportExcelSystemSales")}</span>{" "}
                {t("sp.cleanFromScratchWorkbook")}
              </p>
            </div>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

function ExportDate(props: { side: "from" | "to"; value: string; onChange: (value: string) => void }) {
  const id = `sp-export-${props.side}`;
  return (
    <div>
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {uiLabel(props.side)}
      </label>
      <Input
        id={id}
        type="date"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className="mt-1 w-36"
        data-testid={`input-${id}`}
      />
    </div>
  );
}
