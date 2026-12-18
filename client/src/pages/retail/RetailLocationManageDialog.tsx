// Extracted from ./RetailInventoryOverview.tsx; built on FormDialog.
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Button } from "@/components/ui/button";
import type { Location } from "./retailInventoryTypes";
import { retailText, RetailMessage } from "@/i18n/catalog/retail";

// The submit button is gated per mode through submitDisabled, so neither field needs a schema rule.
const manageSchema = z.object({ name: z.string(), confirmation: z.string() });
type ManageValues = z.infer<typeof manageSchema>;

interface ManageDialogProps {
  editing: Location | null;
  open: boolean;
  deleteMode: boolean;
  setDeleteMode: (value: boolean) => void;
  pending: boolean;
  onClose: () => void;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

interface ManageMode {
  title: string;
  detail: string;
  submitLabel: string;
  submitVariant: "destructive" | undefined;
  submitDisabled: boolean;
  submit: () => Promise<void> | void;
  action: ReactNode;
  field: ReactNode;
}

interface ManageModeOptions extends Pick<
  ManageDialogProps,
  "deleteMode" | "pending" | "setDeleteMode" | "onRename" | "onDelete"
> {
  name: string;
  confirmation: string;
  current: string;
  form: UseFormReturn<ManageValues>;
}

function buildManageMode(options: ManageModeOptions): ManageMode {
  const { deleteMode, pending, setDeleteMode, onRename, onDelete, name, confirmation, current, form } = options;
  if (deleteMode) {
    return {
      title: "Delete location",
      detail: "Only empty locations can be deleted. Historical transactions are retained.",
      submitLabel: "Delete location",
      submitVariant: "destructive",
      submitDisabled: confirmation !== "DELETE",
      submit: onDelete,
      action: (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => {
            setDeleteMode(false);
            form.setValue("confirmation", "");
          }}
        >
          <RetailMessage k="retail.locationDialog.back" />
        </Button>
      ),
      field: (
        <FormTextField
          key="confirmation"
          control={form.control}
          name="confirmation"
          label={retailText("retail.locationDialog.typeDeleteToConfirm")}
          testId="input-retail-location-delete-confirm"
        />
      ),
    };
  }
  return {
    title: "Manage location",
    detail: "Change the display name without changing the location code or stock.",
    submitLabel: "Save name",
    submitVariant: undefined,
    submitDisabled: name.trim() === "" || name.trim() === current,
    submit: () => onRename(name.trim()),
    action: (
      <Button type="button" variant="destructive" disabled={pending} onClick={() => setDeleteMode(true)}>
        <RetailMessage k="retail.locationDialog.deleteLocation" />
      </Button>
    ),
    field: (
      <FormTextField
        key="name"
        control={form.control}
        name="name"
        label={retailText("retail.locationDialog.locationName")}
        testId="input-retail-location-name"
        inputProps={{ maxLength: 120 }}
      />
    ),
  };
}

/**
 * One morphing dialog for renaming a location and, behind an explicit "DELETE"
 * confirmation, deleting it. The same dialog element stays mounted across the
 * manage/delete toggle (open does not change), so only its contents swap.
 */
export function RetailLocationManageDialog(props: ManageDialogProps) {
  const { editing, open, deleteMode, setDeleteMode, pending, onClose, onRename, onDelete } = props;
  const form = useFormDialogForm(manageSchema, { name: "", confirmation: "" });
  const name = form.watch("name");
  const confirmation = form.watch("confirmation");
  const current = editing?.name ?? "";
  const mode = buildManageMode({
    deleteMode,
    pending,
    setDeleteMode,
    onRename,
    onDelete,
    name,
    confirmation,
    current,
    form,
  });
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      form={form}
      title={mode.title}
      description={editing ? `${editing.name} (${editing.code}). ${mode.detail}` : undefined}
      resetValues={{ name: current, confirmation: "" }}
      onSubmit={mode.submit}
      pending={pending}
      confirmDiscard={false}
      otherErrors="caller"
      submitVariant={mode.submitVariant}
      submitLabel={mode.submitLabel}
      submitDisabled={mode.submitDisabled}
      extraActions={mode.action}
    >
      {mode.field}
    </FormDialog>
  );
}
