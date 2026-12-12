import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { SupplierWithBalance } from "./factorySupplierTypes";

interface Props {
  supplier: SupplierWithBalance;
  allSuppliers: SupplierWithBalance[];
  onClose: () => void;
  isPending: boolean;
  onConfirm: (parentId: number | null) => void;
}

const linkSchema = z.object({ destination: requiredChoice() });

export function SupplierBrokerLinkDialog({ supplier, allSuppliers, onClose, isPending, onConfirm }: Props) {
  const form = useFormDialogForm(linkSchema, { destination: "" });
  const destination = form.watch("destination");
  const currentBroker = allSuppliers.find((account) => account.id === supplier.parentId);
  const parentIds = new Set(allSuppliers.map((account) => account.parentId));
  const brokers = allSuppliers.filter(
    (account) =>
      account.id !== supplier.id &&
      account.id !== supplier.parentId &&
      account.companyId === supplier.companyId &&
      account.isActive &&
      account.parentId == null &&
      (account.isBroker || parentIds.has(account.id))
  );
  const selectedBroker = brokers.find((account) => String(account.id) === destination);
  const validDestination = destination === "standalone" || !!selectedBroker;

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      form={form}
      title="Change Broker / Unlink Supplier"
      description={
        <>
          {supplier.name} — <span>Current broker</span>: {currentBroker?.name ?? supplier.parentId}
        </>
      }
      onSubmit={() => {
        if (destination === "standalone") onConfirm(null);
        else if (selectedBroker) onConfirm(selectedBroker.id);
      }}
      pending={isPending}
      pendingLabel="Saving..."
      submitDisabled={!validDestination}
      submitLabel={destination === "standalone" ? "Confirm Unlink" : "Confirm Move"}
      otherErrors="caller"
      submitTestId="button-confirm-supplier-broker-link"
    >
      <FormSelectField
        control={form.control}
        name="destination"
        label="New broker"
        testId="select-supplier-broker-destination"
        placeholder="Choose a destination"
        disabled={isPending}
        options={[
          { value: "standalone", label: "Unlink — standalone supplier" },
          ...brokers.map((broker) => ({ value: String(broker.id), label: broker.name })),
        ]}
        description="No supplier, container, payment, voucher or FX transfer will be deleted or rewritten. Existing broker statement and settlement balances may be regrouped, including historical reports that use the current supplier link. Review the old and new broker balances before confirming."
      />
    </FormDialog>
  );
}
