import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { optionalText, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useAdminOverride } from "@/hooks/use-admin-override";
import { useCreateTransporter } from "./useCreateTransporter";

const transporterSchema = z.object({ name: requiredText(), phone: optionalText(), notes: optionalText() });
const EMPTY_TRANSPORTER = { name: "", phone: "", notes: "" };

export function AddTransporterDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const create = useCreateTransporter(onClose);
  const form = useFormDialogForm(transporterSchema, EMPTY_TRANSPORTER);
  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={(next) => !next && onClose()}
        form={form}
        title="Add Transporter"
        resetValues={EMPTY_TRANSPORTER}
        onSubmit={(values) => wrapAdminAction(() => create.mutate(values), "Create Transporter")}
        pending={create.isPending}
        submitLabel="Create"
        pendingLabel="Creating…"
        otherErrors="caller"
        contentClassName="max-w-md"
        submitTestId="button-create-transporter"
      >
        <FormTextField
          control={form.control}
          name="name"
          label="Name"
          required
          testId="input-transporter-name"
          inputProps={{ placeholder: "Transporter name" }}
        />
        <FormTextField
          control={form.control}
          name="phone"
          label="Phone"
          testId="input-transporter-phone"
          inputProps={{ placeholder: "+961 xx xxx xxx" }}
        />
        <FormTextareaField
          control={form.control}
          name="notes"
          label="Notes"
          testId="input-transporter-notes"
          textareaProps={{ rows: 2 }}
        />
        <p className="text-xs text-muted-foreground">
          A "Transporter Agent" ledger account will be created automatically.
        </p>
      </FormDialog>
      {AdminDialog}
    </>
  );
}
