// Extracted from ./FactoryPendingInvoiceVerify.tsx
import { Button } from "@/components/ui/button";
import { Package, RefreshCw } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryPendingInvoiceOrderLinesFallback({
  isAdminOrOwner,
  canChange,
  setShowRecoverDialog,
}: {
  isAdminOrOwner: boolean;
  canChange: boolean;
  setShowRecoverDialog: Dispatch<SetStateAction<boolean>>;
}) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-brand-soft-border bg-brand-soft p-4"
      data-testid="panel-order-lines-fallback"
    >
      <div className="flex items-start gap-3">
        <Package className="h-5 w-5 text-brand-soft-foreground mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-medium text-brand-soft-foreground">{t("factory-sales.baleCountsSourcedFrom")}</p>
          <p className="text-xs text-brand-soft-foreground mt-0.5">
            {tNode("factory-sales.individualBaleScanRecords", {
              strong: <strong>{t("factory-sales.recoverBales")}</strong>,
            })}
          </p>
        </div>
      </div>
      {isAdminOrOwner && canChange && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowRecoverDialog(true)}
          data-testid="button-recover-bales-from-notice"
        >
          <RefreshCw className="me-2 h-4 w-4" />
          {t("factory-sales.recoverBales")}
        </Button>
      )}
    </div>
  );
}
