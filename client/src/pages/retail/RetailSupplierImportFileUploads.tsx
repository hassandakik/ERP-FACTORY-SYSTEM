import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadSupplierTemplate } from "./retailSupplierImportSpreadsheet";
import type { useRetailSupplierImportDialogState } from "./useRetailSupplierImportDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

export function RetailSupplierImportFileUploads({
  toast,
  importKey,
  handleSpreadsheet,
  busy,
  fileError,
  fileName,
}: {
  toast: ReturnType<typeof useRetailSupplierImportDialogState>["toast"];
  importKey: string;
  handleSpreadsheet: (file?: File) => Promise<void>;
  busy: boolean;
  fileError: string;
  fileName: string;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">
        {t("retail.retailSupplierImportFileUploads.enterCategoryBrandSizeColorQuantity")}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={voidAsync(() =>
          downloadSupplierTemplate().catch((error) =>
            toast({
              title: t("retail.retailSupplierImportFileUploads.templateDownloadFailed"),
              description: error instanceof Error ? error.message : String(error),
              variant: "destructive",
            })
          )
        )}
      >
        <FileSpreadsheet className="me-2 h-4 w-4" /> {t("retail.retailSupplierImportFileUploads.downloadTemplate")}
      </Button>
      <div className="space-y-1.5">
        <Label htmlFor="retail-supplier-excel">{t("retail.retailSupplierImportFileUploads.uploadExcelCsv")}</Label>
        <Input
          key={importKey}
          id="retail-supplier-excel"
          type="file"
          accept=".xlsx,.csv"
          onChange={(event) => void handleSpreadsheet(event.target.files?.[0])}
          disabled={busy}
        />
        {fileName && (
          <p className="text-xs text-muted-foreground" role="status">
            {fileName}
          </p>
        )}
      </div>
      {fileError && (
        <p role="alert" className="text-sm text-destructive">
          {fileError}
          <ErrorHelpButton />
        </p>
      )}
    </div>
  );
}
