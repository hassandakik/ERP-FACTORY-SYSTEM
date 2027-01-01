import { Check } from "lucide-react";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { Button } from "@/components/ui/button";
import { type ProformaSelection } from "@/pages/factory/factorylocationinventory/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function FinalizeProformaSaved({
  proformaName,
  selectedItems,
  totalSelectedBales,
  handleExportExcel,
  handleExportPdf,
  handleCloseFinalizeDialog,
}: {
  proformaName: string;
  selectedItems: ProformaSelection[];
  totalSelectedBales: number;
  handleExportExcel: () => Promise<void>;
  handleExportPdf: () => Promise<void>;
  handleCloseFinalizeDialog: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="space-y-4">
      <div className="text-center py-4">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-success-soft mb-3">
          <Check className="h-6 w-6 text-success-soft-foreground" />
        </div>
        <p className="text-sm text-muted-foreground">
          {tNode("factory-stock.proformaSavedWithItems", {
            proformaName,
            count: selectedItems.length,
            totalSelectedBales,
          })}
        </p>
      </div>
      <div className="flex items-center justify-center gap-3">
        <ReportExportMenu
          options={[
            {
              id: "excel",
              kind: "excel",
              label: t("factory-stock.exportExcel"),
              onSelect: handleExportExcel,
              testId: "button-export-excel",
            },
            {
              id: "pdf",
              kind: "pdf",
              label: t("factory-stock.exportPdf"),
              onSelect: handleExportPdf,
              testId: "button-export-pdf",
            },
          ]}
          data-testid="button-export-proforma"
        />
      </div>
      <div className="flex justify-center pt-2">
        <Button type="button" onClick={handleCloseFinalizeDialog} data-testid="button-done-proforma">
          {t("factory-stock.done")}
        </Button>
      </div>
    </div>
  );
}
