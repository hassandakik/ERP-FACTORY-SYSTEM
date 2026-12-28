// Extracted from ./CostCenterReportsControls.tsx
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useCostCenterReportsState } from "./useCostCenterReportsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { financialCatalog } from "@/i18n/catalog/financial";

export function CostCenterReportsToolbar({
  download,
  exporting,
  setActivityPage,
  setView,
  view,
}: Pick<
  ReturnType<typeof useCostCenterReportsState>,
  "download" | "exporting" | "setActivityPage" | "setView" | "view"
>) {
  const { t } = useModuleTranslation(financialCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-1 flex-wrap">
        {(["centers", "departments", "accounts", "months", "activity"] as const).map((tab) => (
          <Button
            key={tab}
            size="sm"
            variant={view === tab ? "default" : "outline"}
            onClick={() => {
              setView(tab);
              setActivityPage(1);
            }}
          >
            {tab === "centers"
              ? t("financial.byCostCenter")
              : tab === "departments"
                ? t("financial.departments")
                : tab === "accounts"
                  ? t("financial.byExpenseAccount")
                  : tab === "months"
                    ? t("financial.monthly")
                    : t("financial.sourceDrillDown")}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {(["csv", "xlsx", "pdf"] as const).map((format) => (
          <ExportButton
            key={format}
            kind={format === "xlsx" ? "excel" : format}
            size="sm"
            disabled={exporting !== null}
            busy={exporting === format}
            onClick={() => void download(format, view === "activity")}
          />
        ))}
      </div>
    </div>
  );
}
