import { useState } from "react";
import { ErpReportExportMenu, useErpCan, type ErpReportExportOption } from "@/erp-core";
import { REPORT_EXPORT_LABELS } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { stockSummaryProfitabilityCatalog } from "@/i18n/catalog/stock-summary-profitability";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { saveErrorToast } from "@/lib/saveErrorToast";
import type { ExportFile } from "./exportFileParts";
import { writeExcel, writePdf, writePrint } from "./exportTables";

export interface StockSummaryExportMenuProps {
  /** Builds the file when it is asked for, from what is on the screen at that moment. */
  build: () => ExportFile | Promise<ExportFile>;
  /** A second Excel file with everything, where the screen shows only a part. */
  buildWhole?: () => ExportFile;
  disabled?: boolean;
  "data-testid"?: string;
}

export function StockSummaryExportMenu({ build, buildWhole, disabled, ...props }: StockSummaryExportMenuProps) {
  const { t } = useModuleTranslation(stockSummaryProfitabilityCatalog);
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const excel = useErpCan("erp.analytics", "export", { legacyAllowed: true, featureKey: "exp_excel" }).allowed;
  const pdf = useErpCan("erp.analytics", "export", { legacyAllowed: true, featureKey: "exp_pdf" }).allowed;
  const run = (write: (file: ExportFile) => unknown, source: () => ExportFile | Promise<ExportFile>) => async () => {
    setBusy(true);
    try {
      await write(await source());
    } catch (error: unknown) {
      saveErrorToast(toast, { title: t("stock-summary-profitability.exportFailed") })(
        error instanceof Error ? error : new Error(String(error))
      );
    } finally {
      setBusy(false);
    }
  };
  const options: ErpReportExportOption[] = [
    ...(excel
      ? [{ id: "excel", kind: "excel" as const, label: REPORT_EXPORT_LABELS.excel, onSelect: run(writeExcel, build) }]
      : []),
    ...(excel && buildWhole
      ? [
          {
            id: "excel-whole",
            kind: "excel" as const,
            label: t("stock-summary-profitability.excelWhole"),
            onSelect: run(writeExcel, buildWhole),
          },
        ]
      : []),
    ...(pdf
      ? [
          { id: "pdf", kind: "pdf" as const, label: REPORT_EXPORT_LABELS.pdf, onSelect: run(writePdf, build) },
          { id: "print", kind: "print" as const, label: REPORT_EXPORT_LABELS.print, onSelect: run(writePrint, build) },
        ]
      : []),
  ];
  if (!options.length) return null;
  return <ErpReportExportMenu options={options} size="sm" busy={busy} disabled={disabled} {...props} />;
}
