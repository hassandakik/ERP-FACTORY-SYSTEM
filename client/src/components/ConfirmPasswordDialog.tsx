import { getErrorDetails } from "@shared/errorUtils";
import { z } from "zod";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { Lock, ShieldAlert } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";

const confirmPasswordSchema = z.object({ password: z.string() });

interface ConfirmPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
  action: string;
  description?: string;
}

export function ConfirmPasswordDialog({ open, onClose, onConfirmed, action, description }: ConfirmPasswordDialogProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  const form = useFormDialogForm(confirmPasswordSchema, { password: "" });

  const handleOpenChange = (v: boolean) => {
    if (!v) {
      form.reset();
      onClose();
    }
  };

  const confirmPassword = async ({ password }: { password: string }) => {
    try {
      await apiRequest("POST", "/api/auth/confirm-password", { password });
    } catch (err) {
      form.setValue("password", "");
      throw new Error(getErrorDetails(err).optionalMessage || t("panels.incorrectPasswordPleaseTry"), { cause: err });
    }
    form.reset();
    onConfirmed();
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      form={form}
      onSubmit={confirmPassword}
      confirmDiscard={false}
      title={
        <span className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-muted-foreground" />
          {t("panels.confirmPassword")}
        </span>
      }
      submit={{
        label: t("panels.confirm"),
        pendingLabel: t("panels.verifying"),
        disabled: !form.watch("password"),
        testId: "button-submit-confirm-password",
      }}
      cancel={{ label: t("panels.cancel"), testId: "button-cancel-confirm-password" }}
      contentClassName="max-w-sm"
    >
      <div className="rounded-md border border-warning-soft-border bg-warning-soft p-3 flex gap-2">
        <ShieldAlert className="h-4 w-4 text-warning-soft-foreground shrink-0 mt-0.5" />
        <div className="text-sm text-warning-soft-foreground">
          <p className="font-medium">{action}</p>
          {description && <p className="text-xs mt-0.5 opacity-80">{description}</p>}
        </div>
      </div>
      <FormTextField
        control={form.control}
        name="password"
        label={t("panels.yourPassword")}
        inputProps={{
          type: "password",
          placeholder: t("panels.enterPassword"),
          autoFocus: true,
          autoComplete: "current-password",
        }}
        testId="input-confirm-password"
      />
    </FormDialog>
  );
}
