/**
 * TransferProformaDialog — extracted from FactoryProformas.tsx during the Phase 4 split,
 * built on FormDialog (validated form, pending-safe submit, discard prompt).
 */
import { z } from "zod";

import type { useFactoryProformasModel } from "../../factoryproformas/useFactoryProformasModel";
import type { Customer } from "../../factoryproformas/types";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";

type FactoryProformasModel = ReturnType<typeof useFactoryProformasModel>;

const transferSchema = z.object({ targetCustomerId: requiredChoice() });

export function TransferProformaDialog({
  customers,
  setTransferProforma,
  setTransferTargetCustomerId,
  transferProforma,
  transferProformaMutation,
}: {
  customers: FactoryProformasModel["customers"];
  setTransferProforma: FactoryProformasModel["setTransferProforma"];
  setTransferTargetCustomerId: FactoryProformasModel["setTransferTargetCustomerId"];
  transferProforma: FactoryProformasModel["transferProforma"];
  transferProformaMutation: FactoryProformasModel["transferProformaMutation"];
}) {
  const form = useFormDialogForm(transferSchema, { targetCustomerId: "" });
  return (
    <FormDialog
      open={!!transferProforma}
      onOpenChange={(open) => {
        if (!open) {
          setTransferProforma(null);
          setTransferTargetCustomerId("");
        }
      }}
      form={form}
      title="Transfer Proforma"
      description={
        <>
          Move <strong>{transferProforma?.name}</strong> to a different customer. All lines and reservations will be
          moved with it.
        </>
      }
      onSubmit={async (values) => {
        if (!transferProforma) return;
        await transferProformaMutation.mutateAsync({
          id: transferProforma.id,
          targetCustomerId: parseInt(values.targetCustomerId),
        });
      }}
      pending={transferProformaMutation.isPending}
      pendingLabel="Transferring..."
      submitLabel="Transfer"
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-transfer"
      cancelTestId="button-cancel-transfer"
    >
      <div>
        <p className="text-sm font-medium mb-1">Current Customer</p>
        <p className="text-sm text-muted-foreground">
          {customers.find((c: Customer) => c.id === transferProforma?.customerId)?.legalName ?? "—"}
        </p>
      </div>
      <FormSelectField
        control={form.control}
        name="targetCustomerId"
        label="Transfer To"
        required
        testId="select-transfer-customer"
        placeholder="Select customer..."
        options={customers
          .filter((c: Customer) => c.id !== transferProforma?.customerId)
          .map((c: Customer) => ({ value: String(c.id), label: c.legalName }))}
      />
    </FormDialog>
  );
}
