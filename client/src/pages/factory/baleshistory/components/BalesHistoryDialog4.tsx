import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import type { useBalesHistoryModel } from "../useBalesHistoryModel";
import { REPORT_EXPORT_LABELS } from "@/components/export/ReportExportMenu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { panelsText } from "@/i18n/catalog/panels";
import { Download } from "lucide-react";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

type Model = ReturnType<typeof useBalesHistoryModel>;

export function BalesHistoryDialog4({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    showExportDialog,
    setShowExportDialog,
    exportFrom,
    setExportFrom,
    exportTo,
    setExportTo,
    exportLoading,
    handleExport,
  } = model;
  const form = useLinkedDialogForm({ exportFrom, exportTo });
  return (
    <FormDialog
      open={showExportDialog}
      onOpenChange={setShowExportDialog}
      form={form}
      title={t("factory-stock.exportStockRegister")}
      description={t("factory-stock.exportsAllBalesAll")}
      onSubmit={handleExport}
      pending={exportLoading}
      submit={{
        label: (
          <>
            <Download className="me-2 h-4 w-4" aria-hidden="true" />
            {REPORT_EXPORT_LABELS.excel}
          </>
        ),
        pendingLabel: panelsText("panels.exporting"),
        testId: "button-confirm-export",
      }}
      cancel={{ label: t("factory-stock.cancel") }}
      contentClassName="max-w-sm"
    >
      <div className="flex gap-3">
        <BrowseRangeNavigation
          from={exportFrom}
          to={exportTo}
          onChange={(from, to) => {
            setExportFrom(from);
            setExportTo(to);
          }}
          scopeKey="bales-export"
          active={!exportLoading}
          primary={false}
        >
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <FormTextField
              control={form.control}
              name="exportFrom"
              label={t("factory-stock.fromDate")}
              onValueChange={setExportFrom}
              inputProps={{ type: "date" }}
              testId="input-export-from"
              className="flex-1"
            />
            <FormTextField
              control={form.control}
              name="exportTo"
              label={t("factory-stock.toDate")}
              onValueChange={setExportTo}
              inputProps={{ type: "date" }}
              testId="input-export-to"
              className="flex-1"
            />
          </div>
        </BrowseRangeNavigation>
      </div>
    </FormDialog>
  );
}
