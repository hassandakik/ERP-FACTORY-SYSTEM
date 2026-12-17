// Extracted from ./CostCenterReportsControls.tsx
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { useCostCenterReportsState } from "./useCostCenterReportsState";

export function CostCenterReportsToolbar({
  download,
  exporting,
  setOffset,
  setView,
  view,
}: Pick<ReturnType<typeof useCostCenterReportsState>, "download" | "exporting" | "setOffset" | "setView" | "view">) {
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
              setOffset(0);
            }}
          >
            {tab === "centers"
              ? "By Cost Center"
              : tab === "departments"
                ? "Departments"
                : tab === "accounts"
                  ? "By Expense Account"
                  : tab === "months"
                    ? "Monthly"
                    : "Source Drill-down"}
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
