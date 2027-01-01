// Extracted from ./IntercompanyRequests.tsx; built on FormDialog.
import type { Dispatch, SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import { z } from "zod";

import type { ClientErrorLike } from "@/lib/clientError";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { optionalText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { type ICRequest } from "./IntercompanyRequestActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";

const dismissSchema = z.object({ note: optionalText() });

export function IntercompanyRequestDismissDialog({
  dismissDialogRequest,
  setDismissDialogRequest,
  handleDismiss,
  dismissMutation,
}: {
  dismissDialogRequest: ICRequest | null;
  setDismissDialogRequest: Dispatch<SetStateAction<ICRequest | null>>;
  handleDismiss: (note: string) => Promise<void>;
  dismissMutation: UseMutationResult<Response, ClientErrorLike, { id: number; note: string }, unknown>;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const form = useFormDialogForm(dismissSchema, { note: "" });
  return (
    <FormDialog
      open={!!dismissDialogRequest}
      onOpenChange={(open) => {
        if (!open) setDismissDialogRequest(null);
      }}
      form={form}
      title={t("intercompany.dismissRequest")}
      description={t("intercompany.thisWillMarkThe")}
      onSubmit={(values) => handleDismiss(values.note)}
      pending={dismissMutation.isPending}
      submit={{
        pendingLabel: t("intercompany.dismissing"),
        variant: "destructive",
        label: t("intercompany.dismiss"),
        testId: "button-confirm-dismiss",
      }}
      otherErrors="caller"
    >
      <FormTextareaField
        control={form.control}
        name="note"
        label={t("intercompany.noteOptional")}
        testId="input-dismiss-note"
        textareaProps={{ placeholder: t("intercompany.reasonForDismissal") }}
      />
    </FormDialog>
  );
}
