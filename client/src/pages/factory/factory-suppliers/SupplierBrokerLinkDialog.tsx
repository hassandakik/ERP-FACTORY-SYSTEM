import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { SupplierWithBalance } from "./factorySupplierTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

interface Props {
  supplier: SupplierWithBalance;
  allSuppliers: SupplierWithBalance[];
  onClose: () => void;
  isPending: boolean;
  onConfirm: (parentId: number | null) => void;
}

const linkSchema = z.object({ destination: requiredChoice() });

export function SupplierBrokerLinkDialog({ supplier, allSuppliers, onClose, isPending, onConfirm }: Props) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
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
      title={t("factory-suppliers.changeBrokerUnlinkSupplier")}
      description={
        <>
          {supplier.name} — <span>{t("factory-suppliers.currentBroker")}</span>:{" "}
          {currentBroker?.name ?? supplier.parentId}
        </>
      }
      onSubmit={() => {
        if (destination === "standalone") onConfirm(null);
        else if (selectedBroker) onConfirm(selectedBroker.id);
      }}
      pending={isPending}
      submit={{
        pendingLabel: t("factory-suppliers.saving"),
        disabled: !validDestination,
        label: destination === "standalone" ? t("factory-suppliers.confirmUnlink") : t("factory-suppliers.confirmMove"),
        testId: "button-confirm-supplier-broker-link",
      }}
      otherErrors="caller"
    >
      <FormSelectField
        control={form.control}
        name="destination"
        label={t("factory-suppliers.newBroker")}
        testId="select-supplier-broker-destination"
        placeholder={t("factory-suppliers.chooseADestination")}
        disabled={isPending}
        options={[
          { value: "standalone", label: t("factory-suppliers.unlinkStandaloneSupplier") },
          ...brokers.map((broker) => ({ value: String(broker.id), label: broker.name })),
        ]}
        description={t("factory-suppliers.noSupplierContainerPayment")}
      />
    </FormDialog>
  );
}
