import { hasCompanyRule } from "@shared/companyRules";
import type { SpProfitReport } from "./useSpReportsState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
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

/** Title of the profit and loss summary. */
function ProfitLossHeading({ activeProfit }: { activeProfit: SpProfitReport }) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  return (
    <div>
      <CardTitle className="text-sm">{t("sp.profitLossSummary")}</CardTitle>
      <CardDescription className="text-xs">
        {tNode("sp.salesInPeriod", { saleCount: activeProfit.saleCount })}
      </CardDescription>
    </div>
  );
}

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
    <Card>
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
  const fmt = useDisplayUsdFormatter();
  const renderCardDescription = (activeProfit: NonNullable<typeof profit>) => (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <ProfitLossHeading activeProfit={activeProfit} />
          {recordChanges.allowed && isDeveloper && completeMonth && developerCorrection && (
            <Button
              size="sm"
              variant="outline"
              disabled={developerCorrection?.finalized === true}
              data-testid="button-sp-developer-edit-profit"
              onClick={() => {
                setCorrectedProfit(String(developerCorrection?.effectiveNetProfit ?? activeProfit.netProfit ?? "0"));
                setCorrectionReason("");
                setEditProfitOpen(true);
              }}
            >
              {t("sp.editProfit")}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-1">
          {[
            {
              label: t("sp.totalRevenue"),
              value: activeProfit.totalRevenue ?? 0,
              className: "text-success-soft-foreground",
            },
            {
              label: t("sp.cogsBaseLanded"),
              value: -(activeProfit.totalCogs ?? 0),
              className: "text-destructive",
            },
            {
              label: t("sp.grossProfit"),
              value: activeProfit.grossProfit ?? 0,
              className: "font-semibold border-t border-border/40 pt-1 mt-1",
            },
            {
              label: t("sp.sharedCharges"),
              value: -(activeProfit.totalSharedCharges ?? 0),
              className: "text-destructive",
            },
            {
              label: t("sp.netProfit"),
              value: activeProfit.netProfit ?? 0,
              className: "font-bold border-t border-border/40 pt-1 mt-1 text-base",
            },
          ].map((row, i) => (
            <div
              key={i}
              className={`flex items-center justify-between text-sm py-0.5 ${row.className || ""}`}
              data-testid={`row-sp-pl-${i}`}
            >
              <span>{row.label}</span>
              <span className="tabular-nums">
                {fmt(Math.abs(row.value))}
                {row.value < 0 ? ` ${t("sp.cost")}` : ""}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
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
          {renderCardDescription(profit)}

          <GoldenCoastProfitSplit endDate={endDate} company={selectedCompany} />
        </>
      ) : null}

      {!splitsLoading && splits.length > 0 && <FinalizedProfitSplits splits={splits} />}
    </TabsContent>
  );
}

function FinalizedProfitSplits({ splits }: Pick<ReturnType<typeof useSpReportsState>, "splits">) {
  const { t, tNode } = useModuleTranslation(spCatalog);
  const fmt = useDisplayUsdFormatter();
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("sp.finalizedSplits")}</h3>
      {splits.map((s) => (
        <div
          key={s.id}
          className="flex items-center justify-between text-xs py-1.5 border-b border-border/30"
          data-testid={`row-sp-split-${s.id}`}
        >
          <span className="font-mono">{s.periodMonth}</span>
          <span className="text-muted-foreground">
            {tNode("sp.net", { fmt: fmt(Number(s.ourShare ?? 0) + Number(s.supplierShare ?? 0)) })}
          </span>
          <span className="text-success-soft-foreground">{tNode("sp.our", { fmt: fmt(s.ourShare) })}</span>
          <span className="text-warning-soft-foreground">{tNode("sp.sup", { fmt: fmt(s.supplierShare) })}</span>
        </div>
      ))}
    </div>
  );
}
