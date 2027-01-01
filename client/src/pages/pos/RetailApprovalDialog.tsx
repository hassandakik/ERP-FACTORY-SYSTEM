import { useForm } from "react-hook-form";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { approvalReasonLabel } from "./retailTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

interface RetailApprovalDialogProps {
  open: boolean;
  reasons: string[];
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onApprove: (username: string, password: string) => void;
}

/**
 * Manager sign-off for a discount above the company limit or a manual price override.
 * The manager types their own ERP credentials; the server re-prices the exact cart,
 * fingerprints it and returns a short-lived token that checkout consumes once.
 * The form exists only while the window is open, so closing it forgets the credentials
 * and the next person at the till starts from empty fields.
 */
export function RetailApprovalDialog({ open, ...form }: RetailApprovalDialogProps) {
  return open ? <RetailApprovalForm {...form} /> : null;
}

function RetailApprovalForm({ reasons, pending, error, onClose, onApprove }: Omit<RetailApprovalDialogProps, "open">) {
  const { t } = useModuleTranslation(posCatalog);

  const form = useForm({ defaultValues: { username: "", password: "" } });
  const { username, password } = form.watch();

  return (
    <FormDialog
      open
      onOpenChange={(value) => !value && onClose()}
      form={form}
      resetValues={() => form.getValues()}
      confirmDiscard={false}
      onSubmit={(values) => onApprove(values.username.trim(), values.password)}
      title={t("pos.retailApprovalDialog.managerApprovalRequired")}
      description={reasons.length ? reasons.map(approvalReasonLabel).join(" · ") : t("pos.thisDiscountOrPrice")}
      cancel={{ label: t("pos.retailApprovalDialog.cancel") }}
      submit={{
        label: t("pos.approve"),
        pendingLabel: t("pos.approving"),
        disabled: !username.trim() || !password,
        testId: "retail-approval-submit",
      }}
      pending={pending}
      contentTestId="retail-approval-dialog"
    >
      <FormTextField
        control={form.control}
        name="username"
        label={t("pos.retailApprovalDialog.managerUsername")}
        inputProps={{ autoFocus: true, autoComplete: "off" }}
        testId="retail-approval-username"
      />
      <FormTextField
        control={form.control}
        name="password"
        label={t("pos.retailApprovalDialog.managerPassword")}
        inputProps={{ type: "password", autoComplete: "off" }}
        testId="retail-approval-password"
      />
      {error && <div className="text-sm text-destructive">{error}</div>}
    </FormDialog>
  );
}
