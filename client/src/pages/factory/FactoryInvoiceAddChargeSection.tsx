// Extracted from ./FactoryInvoiceChargesCard.tsx
import { Button } from "@/components/ui/button";
import { Pencil } from "lucide-react";
import type { FactoryInvoiceDetailPageModel } from "./FactoryInvoiceDetailPageModel";
import { FactoryInvoiceAddChargeActions, FactoryInvoiceAddChargeFields } from "./FactoryInvoiceAddChargeParts";

/** Add-charge form (or its "Add Charge" toggle) shown under a finalized invoice's charges. */
export function FactoryInvoiceAddChargeSection({
  m,
  postingAccounts,
}: {
  m: FactoryInvoiceDetailPageModel;
  postingAccounts: Array<{ id: number; name: string }>;
}) {
  return (
    <div className="mt-3 pt-3 border-t print:hidden">
      {m.showAddCharge ? (
        <div className="space-y-2">
          <FactoryInvoiceAddChargeFields m={m} postingAccounts={postingAccounts} />
          <p className="text-xs text-muted-foreground">Saving will immediately post an accounting voucher.</p>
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
          <Pencil className="h-3 w-3 mr-1" />
          Add Charge
        </Button>
      )}
    </div>
  );
}
