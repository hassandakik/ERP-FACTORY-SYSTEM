// Extracted from ./FactoryInvoiceChargesCard.tsx
import { Button } from "@/components/ui/button";
import { Pencil } from "lucide-react";
import type { FactoryInvoiceDetailPageModel } from "./FactoryInvoiceDetailPageModel";
import { FactoryInvoiceAddChargeActions, FactoryInvoiceAddChargeFields } from "./FactoryInvoiceAddChargeParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/** Add-charge form (or its "Add Charge" toggle) shown under a finalized invoice's charges. */
export function FactoryInvoiceAddChargeSection({
  m,
  postingAccounts,
}: {
  m: FactoryInvoiceDetailPageModel;
  postingAccounts: Array<{ id: number; name: string }>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mt-3 pt-3 border-t print:hidden">
      {m.showAddCharge ? (
        <div className="space-y-2">
          <FactoryInvoiceAddChargeFields m={m} postingAccounts={postingAccounts} />
          <p className="text-xs text-muted-foreground">{t("factory-sales.savingWillImmediatelyPost")}</p>
          <FactoryInvoiceAddChargeActions m={m} />
        </div>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className="text-xs"
          onClick={() => m.setShowAddCharge(true)}
          data-testid="button-add-charge"
        >
          <Pencil className="h-3 w-3 me-1" />
          {t("factory-sales.addCharge")}
        </Button>
      )}
    </div>
  );
}
