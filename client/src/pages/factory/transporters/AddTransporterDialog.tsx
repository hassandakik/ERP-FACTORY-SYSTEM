import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useCreateTransporter } from "./useCreateTransporter";
import { useAdminOverride } from "@/hooks/use-admin-override";
const schema = z.object({ name: requiredText(), phone: z.string(), notes: z.string() });
const defaults = { name: "", phone: "", notes: "" };
export function AddTransporterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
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
        title="Add Transporter"
        resetValues={defaults}
        contentClassName="max-w-md"
        submitTestId="button-create-transporter"
        submitLabel="Create"
        pendingLabel="Creating…"
        pending={create.isPending}
        otherErrors="caller"
        confirmDiscard={false}
        onSubmit={(values) => wrapAdminAction(() => create.mutate(values), "Create Transporter")}
      >
        <FormTextField
          name="name"
          required
          label="Name"
          control={form.control}
          inputProps={{ placeholder: "Transporter name" }}
          testId="input-transporter-name"
        />
        <FormTextField
          name="phone"
          label="Phone"
          control={form.control}
          inputProps={{ placeholder: "+961 xx xxx xxx" }}
          testId="input-transporter-phone"
        />
        <FormTextareaField
          name="notes"
          label="Notes"
          textareaProps={{ rows: 2 }}
          control={form.control}
          testId="input-transporter-notes"
        />
        <p className="text-xs text-muted-foreground">
          A "Transporter Agent" ledger account will be created automatically.
        </p>
      </FormDialog>
      {AdminDialog}
    </>
  );
}
