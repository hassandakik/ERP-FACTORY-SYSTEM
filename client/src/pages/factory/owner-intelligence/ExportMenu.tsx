import { useState } from "react";
import type { ReportKpi, ReportTable } from "@shared/factoryIntelligence/report";
import type { IntelligenceReport } from "@shared/factoryIntelligence/report";
import { ReportExportMenu, REPORT_EXPORT_LABELS } from "@/components/export/ReportExportMenu";
import { useCanExportExcel } from "@/components/export/RowsExportMenu";
import { useToast } from "@/hooks/use-toast";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";
import { type ExportInput, exportExcel, exportPdf, printReport } from "./reportExport";
import { useCellFormat } from "./useCellFormat";
import { errorText, useSuiteCompany } from "./useReport";

type Props = {
  report: IntelligenceReport;
  tables: readonly ReportTable[];
  kpis: readonly ReportKpi[];
  size?: "default" | "sm";
};

/** Shown only to people who may export; the data is what the server already allowed them to see. */
export function ExportMenu({ report, tables, kpis, size = "sm" }: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const { toast } = useToast();
  const { companyName } = useSuiteCompany();
  const format = useCellFormat();
  const access = useCanExportExcel("factory.analytics");
  const [busy, setBusy] = useState(false);
  if (!access.allowed) return null;
  const input: ExportInput = {
    report,
    tables,
    kpis,
    companyName,
    format,
    period: `${format.cell(report.period.from, "date")} – ${format.cell(report.period.to, "date")}`,
    labels: {
      summary: t("factory.ownerIntelligence.summary"),
      figure: t("factory.ownerIntelligence.figure"),
      value: t("factory.ownerIntelligence.value"),
      previous: t("factory.ownerIntelligence.previousPeriod"),
      basis: t("factory.ownerIntelligence.basis"),
      explanation: t("factory.ownerIntelligence.explanation"),
      notes: t("factory.ownerIntelligence.notes"),
      generated: t("factory.ownerIntelligence.generatedOn"),
      sources: {
        recorded: t("factory.ownerIntelligence.recorded"),
        estimated: t("factory.ownerIntelligence.estimated"),
        simulated: t("factory.ownerIntelligence.simulated"),
      },
    },
  };
  const run = (work: () => void | Promise<void>) => async () => {
    setBusy(true);
    try {
      await work();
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
    <ReportExportMenu
      busy={busy}
      size={size}
      disabled={tables.length === 0 && kpis.length === 0}
      options={[
        { id: "excel", kind: "excel", label: REPORT_EXPORT_LABELS.excel, onSelect: run(() => exportExcel(input)) },
        { id: "pdf", kind: "pdf", label: REPORT_EXPORT_LABELS.pdf, onSelect: run(() => exportPdf(input)) },
        { id: "print", kind: "print", label: REPORT_EXPORT_LABELS.print, onSelect: run(() => printReport(input)) },
      ]}
      data-testid="button-intelligence-export"
    />
  );
}
