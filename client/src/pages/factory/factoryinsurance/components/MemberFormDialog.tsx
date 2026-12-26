import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
/**
 * MemberFormDialog — extracted from FactoryInsurance.tsx during the Phase 4
 * god-file split, built on FormDialog.
 */
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";

import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { numberText, optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormGrid } from "@/components/ui/form";
import type { InsuranceMember } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

const memberSchema = z.object({
  name: requiredText(),
  nationality: optionalText(),
  positionWorking: optionalText(),
  insuranceNumber: optionalText(),
  startDate: requiredText(),
  dob: optionalText(),
  amount: numberText({ nonNegative: true }),
  notes: optionalText(),
});
type MemberValues = z.infer<typeof memberSchema>;

function valuesOf(existing?: InsuranceMember | null): MemberValues {
  return {
    name: existing?.name ?? "",
    nationality: existing?.nationality ?? "",
    positionWorking: existing?.positionWorking ?? "",
    insuranceNumber: existing?.insuranceNumber ?? "",
    startDate: existing?.startDate ?? "",
    dob: existing?.dob ?? "",
    amount: existing?.amount != null ? String(existing.amount) : "",
    notes: existing?.notes ?? "",
  };
}

export function MemberFormDialog({
  open,
  onClose,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  existing?: InsuranceMember | null;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const canSave = existing ? recordChanges.allowed : recordChanges.canCreate("POST", "/api/insurance/members");
  const form = useFormDialogForm(memberSchema, valuesOf(existing));

  const saveMutation = useMutation({
    mutationFn: createSaveRequest({ existing, recordChanges }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
      toast({ title: existing ? t("factory-staff.memberUpdated") : t("factory-staff.memberAdded") });
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.saveFailed") }),
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      form={form}
      title={existing ? t("factory-staff.editMember") : t("factory-staff.addInsuranceMember")}
      resetValues={() => valuesOf(existing)}
      onSubmit={(values) =>
        saveMutation.mutateAsync({
          name: values.name,
          nationality: values.nationality || null,
          positionWorking: values.positionWorking || null,
          insuranceNumber: values.insuranceNumber || null,
          startDate: values.startDate,
          amount: values.amount,
          dob: values.dob || null,
          notes: values.notes || null,
        })
      }
      pending={saveMutation.isPending}
      hideSubmit={!canSave}
      submitLabel={existing ? t("factory-staff.save") : t("factory-staff.addMember")}
      otherErrors="caller"
      contentClassName="max-w-md"
      submitTestId="button-save-member"
      cancelTestId="button-cancel-member"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-staff.name")}
        required
        testId="input-member-name"
        inputProps={{ placeholder: t("factory-staff.fullName3") }}
      />
      <FormGrid minColumnWidth="10rem" className="gap-3">
        <FormTextField
          control={form.control}
          name="nationality"
          label={t("factory-staff.nationality")}
          testId="input-member-nationality"
          inputProps={{ placeholder: t("factory-staff.eGCongolese") }}
        />
        <FormTextField
          control={form.control}
          name="positionWorking"
          label={t("factory-staff.positionWorking")}
          testId="input-member-position"
          inputProps={{ placeholder: t("factory-staff.eGOperator") }}
        />
      </FormGrid>
      <FormTextField
        control={form.control}
        name="insuranceNumber"
        label={t("factory-staff.insuranceNumber")}
        testId="input-member-insurance-number"
        inputProps={{ placeholder: t("factory-staff.eGIns00123") }}
      />
      <FormGrid minColumnWidth="10rem" className="gap-3">
        <FormTextField
          control={form.control}
          name="startDate"
          label={t("factory-staff.startDate")}
          required
          testId="input-member-startdate"
          inputProps={{ type: "date" }}
        />
        <FormTextField
          control={form.control}
          name="dob"
          label={t("factory-staff.dateOfBirth")}
          testId="input-member-dob"
          inputProps={{ type: "date" }}
        />
      </FormGrid>
      <FormNumberField
        control={form.control}
        name="amount"
        label={t("factory-staff.monthlyAmount")}
        required
        testId="input-member-amount"
        inputProps={{ min: "0", step: "0.01", placeholder: "0.00" }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-staff.notes")}
        testId="input-member-notes"
        textareaProps={{ placeholder: t("factory-staff.optionalNotes"), className: "resize-none", rows: 2 }}
      />
    </FormDialog>
  );
}

function createSaveRequest({
  existing,
  recordChanges,
}: {
  existing: InsuranceMember | null | undefined;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
}) {
  return async (data: {
    name: string;
    nationality: string | null;
    positionWorking: string | null;
    insuranceNumber: string | null;
    startDate: string;
    amount: string;
    dob: string | null;
    notes: string | null;
  }) => {
    if (existing) {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return apiRequest("PATCH", `/api/insurance/members/${existing.id}`, data);
    }
    return apiRequest("POST", "/api/insurance/members", data);
  };
}
