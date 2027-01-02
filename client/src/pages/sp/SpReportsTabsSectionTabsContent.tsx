import { hasCompanyRule } from "@shared/companyRules";
import { SURFACE_CLASS } from "@/components/pageLook";
import { FinalizedProfitSplits, ProfitFigures, ProfitLossList } from "./SpProfitFigures";
// Extracted from ./SpReportsTabsSection.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TabsContent } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";
import { QuickMonthlyClose } from "./golden-coast/QuickMonthlyClose";
import { useSpReportsState } from "./useSpReportsState";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { spCatalog } from "@/i18n/catalog/sp";

/** The monthly profit split, part of the Golden Coast module. */
function GoldenCoastProfitSplit({
  endDate,
  company,
}: {
  endDate: string;
  company: ReturnType<typeof useSpReportsState>["selectedCompany"];
}) {
  const { t } = useModuleTranslation(spCatalog);
  if (!hasCompanyRule(company, "golden_coast")) return null;
  return (
    <Card className={`${SURFACE_CLASS} border-0`}>
      <CardHeader>
        <CardTitle className="text-sm">{t("sp.profitSplit")}</CardTitle>
        <CardDescription className="text-xs">{t("sp.chooseTheReportMonth")}</CardDescription>
      </CardHeader>
      <CardContent>
        <QuickMonthlyClose
          periodMonth={endDate.length >= 7 ? endDate.slice(0, 7) : ""}
          companyKey={company?.id ?? "no-company"}
        />
      </CardContent>
    </Card>
  );
}

export function SpReportsTabsSectionTabsContent({
  completeMonth,
  developerCorrection,
  endDate,
  isDeveloper,
  profit,
  profitLoading,
  recordChanges,
  selectedCompany,
  setCorrectedProfit,
  setCorrectionReason,
  setEditProfitOpen,
  setEndDate,
  setStartDate,
  splits,
  splitsLoading,
  startDate,
}: Pick<
  Pick<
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
  >,
  | "completeMonth"
  | "developerCorrection"
  | "endDate"
  | "isDeveloper"
  | "profit"
  | "profitLoading"
  | "recordChanges"
  | "selectedCompany"
  | "setCorrectedProfit"
  | "setCorrectionReason"
  | "setEditProfitOpen"
  | "setEndDate"
  | "setStartDate"
  | "splits"
  | "splitsLoading"
  | "startDate"
>) {
  const { t } = useModuleTranslation(spCatalog);
  const canCorrect = recordChanges.allowed && isDeveloper && completeMonth && developerCorrection;
  return (
    <TabsContent value="profit" className="mt-4 space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <ReportPeriodFilter
          value={{ fromDate: startDate, toDate: endDate, preset: startDate || endDate ? "custom" : "all_time" }}
          onChange={(v) => {
            setStartDate(v.fromDate);
            setEndDate(v.toDate);
          }}
          data-testid="sp-profit-period"
        />
      </div>
      {profitLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("sp.loading")}
        </div>
      ) : profit ? (
        <>
          <ProfitFigures profit={profit} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <ProfitLossList
              profit={profit}
              action={
                canCorrect && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={developerCorrection.finalized === true}
                    data-testid="button-sp-developer-edit-profit"
                    onClick={() => {
                      setCorrectedProfit(String(developerCorrection.effectiveNetProfit ?? profit.netProfit ?? "0"));
                      setCorrectionReason("");
                      setEditProfitOpen(true);
                    }}
                  >
                    {t("sp.editProfit")}
                  </Button>
                )
              }
            />
            <GoldenCoastProfitSplit endDate={endDate} company={selectedCompany} />
          </div>
        </>
      ) : null}

      {!splitsLoading && splits.length > 0 && <FinalizedProfitSplits splits={splits} />}
    </TabsContent>
  );
}
