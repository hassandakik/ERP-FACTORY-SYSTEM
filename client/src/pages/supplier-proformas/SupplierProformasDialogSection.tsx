import { LabelledInput, LabelledTextarea } from "@/components/ui/labelled-input";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useForm } from "react-hook-form";
// Extracted from ./SupplierProformasSection.tsx
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSupplierProformasState } from "./useSupplierProformasState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProformasCatalog } from "@/i18n/catalog/supplier-proformas";

type CreateProps = Pick<
  ReturnType<typeof useSupplierProformasState>,
  | "createDestinationId"
  | "createMutation"
  | "createNotes"
  | "createRef"
  | "destinations"
  | "ownerCompanyId"
  | "setCreateDestinationId"
  | "setCreateNotes"
  | "setCreateRef"
  | "setShowCreateDialog"
  | "showCreateDialog"
>;
export function SupplierProformasDialogSection({
  createDestinationId,
  createMutation,
  createNotes,
  createRef,
  destinations,
  ownerCompanyId,
  setCreateDestinationId,
  setCreateNotes,
  setCreateRef,
  setShowCreateDialog,
  showCreateDialog,
}: CreateProps) {
  const { t } = useModuleTranslation(supplierProformasCatalog);
  const destinationCompanyId = Number(createDestinationId || ownerCompanyId);
  const dialog = useForm({
    values: { reference: createRef, notes: createNotes, destinationCompanyId },
    mode: "onChange",
  });
  const blocked = !createRef.trim() || !destinationCompanyId;
  return (
    <FormDialog
      open={showCreateDialog}
      onOpenChange={setShowCreateDialog}
      form={dialog}
      title={t("supplier-proformas.createProforma")}
      contentClassName="max-w-md"
      submitLabel={t("supplier-proformas.create")}
      submitTestId="button-confirm-create"
      pending={createMutation.isPending}
      submitDisabled={blocked}
      otherErrors="caller"
      onSubmit={(values) => {
        if (!blocked) return createMutation.mutateAsync(values);
      }}
    >
      <div className="space-y-4">
        <LabelledInput
          wrapperClassName="space-y-1"
          label={t("supplier-proformas.reference")}
          value={createRef}
          onChange={(e) => setCreateRef(e.target.value)}
          placeholder={t("supplier-proformas.eGPf2026")}
          data-testid="input-proforma-ref"
        />
        <LabelledTextarea
          wrapperClassName="space-y-1"
          label={t("supplier-proformas.notes")}
          value={createNotes}
          onChange={(e) => setCreateNotes(e.target.value)}
          placeholder={t("supplier-proformas.optionalNotes")}
          data-testid="input-proforma-notes"
        />
        <div>
          <label className="text-sm font-medium mb-1 block">{t("supplier-proformas.destinationCompany")}</label>
          <Select value={createDestinationId || String(ownerCompanyId ?? "")} onValueChange={setCreateDestinationId}>
            <SelectTrigger
              aria-label={t("supplier-proformas.destinationCompany2")}
              data-testid="select-proforma-destination"
            >
              <SelectValue placeholder={t("supplier-proformas.selectDestination")} />
            </SelectTrigger>
            <SelectContent>
              {destinations.map((company) => (
                <SelectItem key={company.id} value={String(company.id)}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </FormDialog>
  );
}
