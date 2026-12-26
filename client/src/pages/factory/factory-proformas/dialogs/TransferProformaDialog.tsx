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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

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
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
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
      title={t("factory-sales.transferProforma")}
      description={<>{tNode("factory-sales.moveToADifferent", { name: <strong>{transferProforma?.name}</strong> })}</>}
      onSubmit={async (values) => {
        if (!transferProforma) return;
        await transferProformaMutation.mutateAsync({
          id: transferProforma.id,
          targetCustomerId: parseInt(values.targetCustomerId),
        });
      }}
      pending={transferProformaMutation.isPending}
      pendingLabel={t("factory-sales.transferring")}
      submitLabel={t("factory-sales.transfer")}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-confirm-transfer"
      cancelTestId="button-cancel-transfer"
    >
      <div>
        <p className="text-sm font-medium mb-1">{t("factory-sales.currentCustomer")}</p>
        <p className="text-sm text-muted-foreground">
          {customers.find((c: Customer) => c.id === transferProforma?.customerId)?.legalName ?? "—"}
        </p>
      </div>
      <FormSelectField
        control={form.control}
        name="targetCustomerId"
        label={t("factory-sales.transferTo")}
        required
        testId="select-transfer-customer"
        placeholder={t("factory-sales.selectCustomer")}
        options={customers
          .filter((c: Customer) => c.id !== transferProforma?.customerId)
          .map((c: Customer) => ({ value: String(c.id), label: c.legalName }))}
      />
    </FormDialog>
  );
}
