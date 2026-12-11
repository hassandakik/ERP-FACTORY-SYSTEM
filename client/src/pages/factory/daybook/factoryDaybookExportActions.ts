// Extracted from ./useFactoryDaybookActions.ts
import { fetchAllDaybookEntries } from "@/lib/daybookPaginationClient";
import { exportFactoryDaybookDetailed, exportFactoryDaybookSummary } from "./factoryDaybookExports";
import type { useFactoryDaybookFiltersModel } from "./useFactoryDaybookFiltersModel";

type ExportContext = Pick<
  ReturnType<typeof useFactoryDaybookFiltersModel>,
  "canExportAmounts" | "queryParams" | "formatDisplayDate" | "setIsExportingDetailed" | "toast" | "exportProjection"
>;

export function factoryDaybookExportActions(context: ExportContext) {
  async function exportWorkbook(detailed: boolean) {
    if (!context.canExportAmounts()) return;
    if (detailed) context.setIsExportingDetailed(true);
    try {
      const rows = await fetchAllDaybookEntries(new URLSearchParams(context.queryParams));
      if (!context.canExportAmounts()) return;
      const entries = rows.filter((entry) => entry.txType !== "WORKER_EDITED");
      if (entries.length === 0) {
        context.toast({
          title: "No data to export",
          description: "No entries found for the current filters.",
          variant: "destructive",
        });
        return;
      }
      const write = detailed ? exportFactoryDaybookDetailed : exportFactoryDaybookSummary;
      const { fileName, rowCount } = await write(entries, context.formatDisplayDate, context.exportProjection);
      context.toast({ title: "Export successful", description: `Downloaded ${fileName} with ${rowCount} entries.` });
    } catch (error) {
      context.toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "The complete filtered daybook could not be exported.",
        variant: "destructive",
      });
    } finally {
      if (detailed) context.setIsExportingDetailed(false);
    }
  }
  return { handleExportToExcel: () => exportWorkbook(false), handleExportDetailedToExcel: () => exportWorkbook(true) };
}
