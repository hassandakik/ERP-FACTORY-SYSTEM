import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

const approveSchema = z.object({ notes: optionalText() });

export function FactoryPendingInvoiceVerifyDialog1({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { showApproveDialog, setShowApproveDialog, verifyMutation } = model;
  const form = useFormDialogForm(approveSchema, { notes: "" });
  return (
    <FormDialog
      open={showApproveDialog}
      onOpenChange={setShowApproveDialog}
      form={form}
      title={t("factory-sales.approveVerifyOrder")}
      description={t("factory-sales.thisWillMarkThe2")}
      resetValues={{ notes: "" }}
      onSubmit={(values) => {
        verifyMutation.mutate({ approved: true, notes: values.notes || undefined });
        setShowApproveDialog(false);
      }}
      pending={verifyMutation.isPending}
      submit={{ label: t("factory-sales.confirm"), testId: "button-confirm-approve" }}
      contentClassName="max-w-md"
      otherErrors="caller"
      cancel={{ testId: "button-cancel-approve" }}
    >
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-sales.notes")}
        testId="input-approve-notes"
        textareaProps={{ placeholder: t("factory-sales.optionalNotes") }}
      />
    </FormDialog>
  );
}
