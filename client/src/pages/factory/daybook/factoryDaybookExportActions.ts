// Extracted from ./useFactoryDaybookActions.ts
import { fetchAllDaybookEntries } from "@/lib/daybookPaginationClient";
import { exportFactoryDaybookDetailed, exportFactoryDaybookSummary } from "./factoryDaybookExports";
import type { useFactoryDaybookFiltersModel } from "./useFactoryDaybookFiltersModel";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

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
          title: factoryBooksText("factory-books.noDataToExport"),
          description: factoryBooksText("factory-books.noEntriesFoundFor"),
          variant: "destructive",
        });
        return;
      }
      const write = detailed ? exportFactoryDaybookDetailed : exportFactoryDaybookSummary;
      const { fileName, rowCount } = await write(entries, context.formatDisplayDate, context.exportProjection);
      context.toast({
        title: factoryBooksText("factory-books.exportSuccessful"),
        description: factoryBooksText("factory-books.downloadedWithEntries", {
          fileName: String(fileName),
          rowCount: String(rowCount),
        }),
      });
    } catch (error) {
      context.toast({
        title: factoryBooksText("factory-books.exportFailed"),
        description:
          error instanceof Error ? error.message : factoryBooksText("factory-books.theCompleteFilteredDaybook"),
        variant: "destructive",
      });
    } finally {
      if (detailed) context.setIsExportingDetailed(false);
    }
  }
  return { handleExportToExcel: () => exportWorkbook(false), handleExportDetailedToExcel: () => exportWorkbook(true) };
}
