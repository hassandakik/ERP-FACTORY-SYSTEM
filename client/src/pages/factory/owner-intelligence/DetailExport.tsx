import { useState } from "react";
import type { IntelligenceFeatureKey } from "@shared/factoryIntelligence/features";
import type { DetailPage, ReportColumn, ReportRow } from "@shared/factoryIntelligence/report";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { buildRowsExportSheet, excelSheetName, useCanExportExcel } from "@/components/export/RowsExportMenu";
import { useToast } from "@/hooks/use-toast";
import { exportFileName } from "@/lib/exportFile";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { isNumericKind, useCellFormat } from "./useCellFormat";
import { errorText, type QueryParams, suiteUrl } from "./useReport";

const EXPORT_PAGE = 500;
export const EXPORT_LIMIT = 10_000;

type Props = {
  feature: IntelligenceFeatureKey;
  params: QueryParams;
  title: string;
  total: number;
  columns: readonly ReportColumn[];
};

/** Every record of the list, not only the page on screen; read page by page so one export cannot overload the server. */
export function DetailExport({ feature, params, title, total, columns }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { toast } = useToast();
  const { cell, projection, currencyCode } = useCellFormat();
  const access = useCanExportExcel("factory.analytics");
  const [busy, setBusy] = useState(false);
  if (!access.allowed) return null;

  const run = async () => {
    setBusy(true);
    try {
      const rows: ReportRow[] = [];
      const pages = Math.ceil(Math.min(total, EXPORT_LIMIT) / EXPORT_PAGE);
      for (let page = 1; page <= pages; page += 1) {
        const url = suiteUrl(feature, "details", { ...params, page: String(page), pageSize: String(EXPORT_PAGE) });
        const result = (await (await factoryApiRequest("GET", url)).json()) as DetailPage;
        rows.push(...result.rows);
      }
      const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      await exportOperationalWorkbook({
        title,
        currencyCode,
        fileName: exportFileName(title, "xlsx", { from: params.from, to: params.to }),
        sheets: [
          buildRowsExportSheet({
            name: excelSheetName(title, new Set()),
            rows,
            columns: columns.map((column) => ({
              header: column.label,
              type:
                column.kind === "money"
                  ? ("money" as const)
                  : isNumericKind(column.kind)
                    ? ("number" as const)
                    : ("text" as const),
              value: (row: ReportRow) => {
                const value = row[column.id];
                if (typeof value === "number") return column.kind === "money" ? projection.amount(value) : value;
                return value === null || value === undefined ? null : cell(value, column.kind);
              },
            })),
          }),
        ],
      });
      if (total > EXPORT_LIMIT)
        toast({
          title: t("factory.ownerIntelligence.onlyTheFirstCountRecordsWereExported", { count: EXPORT_LIMIT }),
          description: t("factory.ownerIntelligence.chooseAShorterPeriodToExportThe"),
        });
    } catch (error) {
      toast({
        title: t("factory.ownerIntelligence.exportFailed"),
        description: errorText(error),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <ExportButton
      kind="excel"
      size="sm"
      variant="outline"
      busy={busy}
      disabled={busy || total === 0}
      onClick={() => void run()}
    />
  );
}
