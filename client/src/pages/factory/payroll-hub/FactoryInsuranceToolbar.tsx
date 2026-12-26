// Extracted from ./FactoryInsurance.tsx
import { Plus, Trash2, DollarSign, Receipt, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function FactoryInsuranceToolbar({
  recordChanges,
  canClearInsurance,
  setShowClearDialog,
  setShowImportDialog,
  setShowExtraCharges,
  setShowGenDialog,
  setShowAddDialog,
}: {
  recordChanges: ExistingRecordChangeAccess;
  canClearInsurance: boolean;
  setShowClearDialog: Dispatch<SetStateAction<boolean>>;
  setShowImportDialog: Dispatch<SetStateAction<boolean>>;
  setShowExtraCharges: Dispatch<SetStateAction<boolean>>;
  setShowGenDialog: Dispatch<SetStateAction<boolean>>;
  setShowAddDialog: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {recordChanges.allowed && canClearInsurance && (
        <Button
          variant="destructive"
          className="rounded-xl border border-destructive-soft-border bg-destructive text-white shadow-sm shadow-red-700/15 hover:bg-destructive/90"
          onClick={() => setShowClearDialog(true)}
          data-testid="button-clear-all-insurance"
        >
          <Trash2 className="h-4 w-4 me-1" />
          {t("factory-payroll.clearAll")}
        </Button>
      )}
      {recordChanges.allowed && (
        <>
          <Button
            variant="outline"
            className="rounded-xl border-slate-300/80 bg-white/75 text-foreground shadow-sm hover:bg-blue-50 dark:border-slate-600/80 dark:bg-slate-900/70 dark:hover:bg-blue-950/80"
            onClick={() => setShowImportDialog(true)}
            data-testid="button-import-insurance"
          >
            <FileSpreadsheet className="h-4 w-4 me-1" />
            {t("factory-payroll.importExcel")}
          </Button>
          <Button
            variant="outline"
            className="rounded-xl border-slate-300/80 bg-white/75 text-foreground shadow-sm hover:bg-blue-50 dark:border-slate-600/80 dark:bg-slate-900/70 dark:hover:bg-blue-950/80"
            onClick={() => setShowExtraCharges(true)}
            data-testid="button-extra-charges"
          >
            <Receipt className="h-4 w-4 me-1" />
            {t("factory-payroll.addExtraCharges")}
          </Button>
          <Button
            className="rounded-xl bg-blue-700 text-white shadow-md shadow-blue-700/20 hover:bg-blue-800 "
            onClick={() => setShowGenDialog(true)}
            data-testid="button-generate-entries"
          >
            <DollarSign className="h-4 w-4 me-1" />
            {t("factory-payroll.generateEntries")}
          </Button>
        </>
      )}
      {recordChanges.canCreate("POST", "/api/insurance/members") && (
        <Button
          variant="outline"
          className="rounded-xl border-blue-300 bg-blue-50 text-blue-900 shadow-sm hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-100 dark:hover:bg-blue-500/25"
          onClick={() => setShowAddDialog(true)}
          data-testid="button-add-member"
        >
          <Plus className="h-4 w-4 me-1" />
          {t("factory-payroll.addMember")}
        </Button>
      )}
    </div>
  );
}
