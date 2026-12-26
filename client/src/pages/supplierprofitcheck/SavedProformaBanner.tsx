// Extracted from ./SupplierProfitCheckSetup.tsx
import { CheckCircle, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type ProfitModel } from "./SupplierProfitCheckSetupOtwContainerPicker";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

export function SavedProformaBanner({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  if (!model.savedProforma) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 justify-between rounded-xl border border-success-soft-border bg-success-soft px-4 py-2.5">
      <div className="flex items-center gap-2">
        <CheckCircle className="w-4 h-4 text-success-soft-foreground shrink-0" />
        <span className="text-sm font-medium">{t("supplierprofitcheck.proformaSaved")}</span>
        <span className="font-mono text-sm text-success-soft-foreground">{model.savedProforma.reference}</span>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={voidAsync(model.handleExportSupplier)}
          data-testid="button-export-supplier"
        >
          <Download className="w-3.5 h-3.5 me-1.5" /> {t("supplierprofitcheck.supplierExcel")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={voidAsync(model.handleExportInternal)}
          data-testid="button-export-internal"
        >
          <FileText className="w-3.5 h-3.5 me-1.5" /> {t("supplierprofitcheck.analysisExcel")}
        </Button>
      </div>
    </div>
  );
}
