import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";

type FactorySuppliersModel = ReturnType<typeof useFactorySuppliersModel>;
import { SupplierWithBalance } from "./factorySupplierTypes";
import { FactorySupplier } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

interface SupplierFormDialogProps {
  createOpen: boolean;
  setCreateOpen: (val: boolean) => void;
  editingSupplier: FactorySupplier | null;
  setEditingSupplier: (val: FactorySupplier | null) => void;
  formData: FactorySuppliersModel["formData"];
  setFormData: FactorySuppliersModel["setFormData"];
  formRole: "broker" | "standalone" | "linked";
  setFormRole: (val: "broker" | "standalone" | "linked") => void;
  allSuppliers: SupplierWithBalance[];
  createSubAccountParentId: number | null;
  setCreateSubAccountParentId: (val: number | null) => void;
  createMutation: FactorySuppliersModel["createMutation"];
  updateMutation: FactorySuppliersModel["updateMutation"];
  resetForm: () => void;
  wrapAdminAction: (fn: () => void, title: string) => void;
}

export function SupplierFormDialog({
  createOpen,
  setCreateOpen,
  editingSupplier,
  setEditingSupplier,
  formData,
  setFormData,
  formRole,
  setFormRole,
  allSuppliers,
  createSubAccountParentId,
  setCreateSubAccountParentId,
  createMutation,
  updateMutation,
  resetForm,
  wrapAdminAction,
}: SupplierFormDialogProps) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const brokers = allSuppliers.filter((s) => !s.parentId && s.isActive !== false);

  const handleSubmit = () => {
    // Derive isBroker + parentId from the current formRole so the type change
    // is always persisted, regardless of whether we're creating or editing.
    const rolePayload =
      formRole === "broker"
        ? { isBroker: true, parentId: null }
        : formRole === "linked"
          ? { isBroker: false, parentId: formData.parentId ?? null }
          : { isBroker: false, parentId: null };

    if (editingSupplier) {
      updateMutation.mutate({ id: editingSupplier.id, ...formData, ...rolePayload });
    } else {
      createMutation.mutate({ ...formData, ...rolePayload });
    }
  };

  const form = useLinkedDialogForm({ ...formData, formRole, parentId: String(formData.parentId || "") });
  const set = (field: "name" | "contactPerson" | "phone" | "email" | "address" | "notes") => (value: string) =>
    setFormData({ ...formData, [field]: value });
  const submitText = editingSupplier ? t("factory-suppliers.updateSupplier") : t("factory-suppliers.createSupplier");
  return (
    <FormDialog
      open={createOpen || !!editingSupplier}
      onOpenChange={(open) => {
        if (open) return;
        setCreateOpen(false);
        setEditingSupplier(null);
        setCreateSubAccountParentId(null);
        resetForm();
      }}
      form={form}
      title={editingSupplier ? t("factory-suppliers.editSupplier") : t("factory-suppliers.addNewSupplier")}
      onSubmit={() => wrapAdminAction(handleSubmit, submitText)}
      submit={{
        disabled: !formData.name,
        label: editingSupplier ? t("factory-suppliers.update") : t("factory-suppliers.create"),
        pendingLabel: t("factory-suppliers.saving"),
        testId: "button-save-supplier",
      }}
      pending={createMutation.isPending || updateMutation.isPending}
      cancel={{ label: t("factory-suppliers.cancel") }}
      otherErrors="caller"
    >
      <FormSelectField
        control={form.control}
        name="formRole"
        label={t("factory-suppliers.accountType")}
        onValueChange={(role) => {
          if (role !== "broker" && role !== "standalone" && role !== "linked") return;
          setFormRole(role);
          if (role !== "linked") setFormData({ ...formData, parentId: null });
        }}
        disabled={!!createSubAccountParentId}
        options={[
          { value: "standalone", label: t("factory-suppliers.standaloneSupplier") },
          { value: "broker", label: t("factory-suppliers.brokerParentAccount") },
          { value: "linked", label: t("factory-suppliers.linkedSupplierSubAccount") },
        ]}
      />
      {formRole === "linked" && (
        <FormSelectField
          control={form.control}
          name="parentId"
          label={t("factory-suppliers.parentBroker")}
          onValueChange={(id) => setFormData({ ...formData, parentId: parseInt(id) })}
          disabled={!!createSubAccountParentId}
          placeholder={t("factory-suppliers.selectBroker")}
          options={brokers.map((broker) => ({ value: String(broker.id), label: broker.name }))}
        />
      )}
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-suppliers.name")}
        onValueChange={set("name")}
        inputProps={{ placeholder: t("factory-suppliers.supplierOrBrokerName") }}
        testId="input-supplier-name"
      />
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
        <FormTextField
          control={form.control}
          name="contactPerson"
          label={t("factory-suppliers.contactPerson")}
          onValueChange={set("contactPerson")}
        />
        <FormTextField
          control={form.control}
          name="phone"
          label={t("factory-suppliers.phone")}
          onValueChange={set("phone")}
        />
      </div>
      <FormTextField
        control={form.control}
        name="email"
        label={t("factory-suppliers.email")}
        onValueChange={set("email")}
        inputProps={{ type: "email" }}
      />
      <FormTextField
        control={form.control}
        name="address"
        label={t("factory-suppliers.address")}
        onValueChange={set("address")}
      />
      <FormTextField
        control={form.control}
        name="notes"
        label={t("factory-suppliers.notes")}
        onValueChange={set("notes")}
      />
    </FormDialog>
  );
}
