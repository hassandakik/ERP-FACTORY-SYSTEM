import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { fmtNum } from "../utils";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";

const proformaSchema = z.object({ proformaId: requiredChoice() });

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog5({ model }: { model: Model }) {
  const {
    showProformaDialog,
    setShowProformaDialog,
    selectedProformaId,
    setSelectedProformaId,
    proformas,
    selectedProforma,
    applyProformaMutation,
  } = model;
  const form = useFormDialogForm(proformaSchema, { proformaId: "" });
  return (
    <FormDialog
      open={showProformaDialog}
      onOpenChange={setShowProformaDialog}
      form={form}
      title="Apply Proforma Prices"
      resetValues={() => ({ proformaId: selectedProformaId })}
      onSubmit={(values) => applyProformaMutation.mutateAsync(parseInt(values.proformaId))}
      pending={applyProformaMutation.isPending}
      submitLabel="Apply Prices"
      pendingLabel="Applying…"
      hideSubmit={proformas.length === 0}
      contentClassName="max-w-md"
      otherErrors="caller"
      submitTestId="button-confirm-proforma"
      cancelTestId="button-cancel-proforma"
    >
      <p className="text-sm text-muted-foreground">
        Select a proforma to apply its article prices to all matching bales in this order. Only bales with a matching
        article code will be updated.
      </p>
      {proformas.length === 0 ? (
        <p className="text-sm text-muted-foreground italic">No proformas found for this customer.</p>
      ) : (
        <FormSelectField
          control={form.control}
          name="proformaId"
          label="Proforma"
          testId="select-proforma"
          placeholder="Select a proforma..."
          onValueChange={setSelectedProformaId}
          options={proformas.map((p) => ({
            value: String(p.id),
            label: `${p.name} (${p.lineCount} line${p.lineCount !== 1 ? "s" : ""})`,
            testId: `option-proforma-${p.id}`,
          }))}
        />
      )}
      {selectedProformaId && selectedProforma?.lines?.length ? (
        <div className="rounded-md border p-3 space-y-1 max-h-48 overflow-y-auto">
          <p className="text-xs font-medium text-muted-foreground mb-2">Price lines in this proforma:</p>
          {selectedProforma.lines.map((l, i) => {
            const perKgPrice = l.pricingMode === "per_kg" ? l.pricePerKg : null;
            const isPerKg = !!perKgPrice;
            const wt = parseFloat(l.weightPerBaleKg ?? "0");
            const pkgKgRate = perKgPrice ? parseFloat(perKgPrice) : 0;
            // Show weight × rate when weight is known; otherwise just show the rate
            const effectivePrice = isPerKg ? (wt > 0 ? wt * pkgKgRate : 0) : parseFloat(l.pricePerBale) || 0;
            return (
              <div key={i} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{l.articleCode}</span>
                <div className="text-end">
                  {isPerKg ? (
                    <>
                      <span className="font-medium">${fmtNum(pkgKgRate)}/kg</span>
                      {wt > 0 && (
                        <span className="text-xs text-muted-foreground ms-1">(≈${fmtNum(effectivePrice)}/bale)</span>
                      )}
                    </>
                  ) : (
                    <span className="font-medium">${fmtNum(effectivePrice)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </FormDialog>
  );
}
