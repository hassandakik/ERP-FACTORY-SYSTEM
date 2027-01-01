import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useCreateTransporter } from "./useCreateTransporter";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";
const schema = z.object({ name: requiredText(), phone: z.string(), notes: z.string() });
const defaults = { name: "", phone: "", notes: "" };
export function AddTransporterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const create = useCreateTransporter(onClose);
  const form = useFormDialogForm(schema, defaults);
  return (
    <>
      <FormDialog
        form={form}
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
        title={t("factory-loading.addTransporter")}
        resetValues={defaults}
        contentClassName="max-w-md"
        submit={{
          testId: "button-create-transporter",
          label: t("factory-loading.create"),
          pendingLabel: t("factory-loading.creating"),
        }}
        pending={create.isPending}
        otherErrors="caller"
        confirmDiscard={false}
        onSubmit={(values) => wrapAdminAction(() => create.mutate(values), t("factory-loading.createTransporter"))}
      >
        <FormTextField
          name="name"
          required
          label={t("factory-loading.name")}
          control={form.control}
          inputProps={{ placeholder: t("factory-loading.transporterName") }}
          testId="input-transporter-name"
        />
        <FormTextField
          name="phone"
          label={t("factory-loading.phone")}
          control={form.control}
          inputProps={{ placeholder: t("factory-loading.t961XxXxxXxx") }}
          testId="input-transporter-phone"
        />
        <FormTextareaField
          name="notes"
          label={t("factory-loading.notes")}
          textareaProps={{ rows: 2 }}
          control={form.control}
          testId="input-transporter-notes"
        />
        <p className="text-xs text-muted-foreground">{t("factory-loading.aTransporterAgentLedger")}</p>
      </FormDialog>
      {AdminDialog}
    </>
  );
}
