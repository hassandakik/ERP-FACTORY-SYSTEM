import { getErrorDetails } from "@shared/errorUtils";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import type { Container } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog, containersText } from "@/i18n/catalog/containers";

interface ImportExportParams {
  containers: Container[];
  getSupplierName: (supplierId: number) => string;
  formatDisplayDate: (date: string) => string;
  canExportCosts: boolean;
  canExportFiltered?: boolean;
}

export function useContainerImportExport({
  containers,
  getSupplierName,
  formatDisplayDate,
  canExportCosts,
  canExportFiltered = true,
}: ImportExportParams) {
  const { t } = useModuleTranslation(containersCatalog);
  const { toast } = useToast();

  const exportToExcel = async () => {
    try {
      if (!canExportFiltered) throw new Error("Load container data before exporting the filtered list.");
      const data = containers.map((container) => ({
        "Container Number": container.containerNumber,
        Supplier: getSupplierName(container.supplierId),
        Status: container.status,
        ...(canExportCosts ? { Amount: parseFloat(container.grandTotal || "0") } : {}),
        "Import Date": formatDisplayDate(container.importDate),
      }));
      const { columnsFromOperationalRows, exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
      await exportOperationalWorkbook({
        title: containersText("containers.containers"),
        fileName: "containers.xlsx",
        sheets: [
          {
            name: containersText("containers.containers"),
            rows: data,
            columns: columnsFromOperationalRows(data, {
              orderedHeaders: [
                "Container Number",
                "Supplier",
                "Status",
                ...(canExportCosts ? ["Amount"] : []),
                "Import Date",
              ],
              types: { Amount: "money" },
            }),
          },
        ],
      });
    } catch (error) {
      toast({
        title: t("containers.exportFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    }
  };

  const exportAllContainersFull = async () => {
    if (!navigator.onLine) {
      toast({
        title: t("containers.notAvailableOffline"),
        description: t("containers.exportsRequire"),
        variant: "destructive",
      });
      return;
    }
    try {
      await downloadFromUrl("/api/containers/export-all", {
        fileName: exportFileName("containers full export", "xlsx"),
      });
      toast({ title: t("containers.exportSuccessful"), description: t("containers.allContainers") });
    } catch (error) {
      toast({
        title: t("containers.exportFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    }
  };

  return { exportToExcel, exportAllContainersFull };
}
