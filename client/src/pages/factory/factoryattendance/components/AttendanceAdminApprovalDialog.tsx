import { ShieldCheck } from "lucide-react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { AttendanceAdminCredentials } from "../attendanceEditPolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

const approvalSchema = z.object({
  adminUsername: requiredText(),
  adminPassword: z.string().min(1, FORM_MESSAGES.required),
});

const EMPTY_APPROVAL = { adminUsername: "", adminPassword: "" };

export function AttendanceAdminApprovalDialog({
  open,
  onOpenChange,
  onApprove,
  isPending,
  dates,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (credentials: AttendanceAdminCredentials) => void;
  isPending: boolean;
  dates: string[];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const form = useFormDialogForm(approvalSchema, EMPTY_APPROVAL);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" /> {t("factory-staff.adminApprovalRequired")}
        </span>
      }
      description={
        <>
          {t("factory-staff.earlierAttendanceIsLocked")}
          {dates.length > 0 && (
            <span className="mt-2 block font-medium">
              {dates.length === 1
                ? t("factory-staff.date", { dates: String(dates[0]) })
                : t("factory-staff.earlierDatesTo", {
                    count: String(dates.length),
                    dates: String(dates[0]),
                    dates2: String(dates[dates.length - 1]),
                  })}
            </span>
          )}
        </>
      }
      resetValues={EMPTY_APPROVAL}
      onSubmit={(values) => onApprove({ adminUsername: values.adminUsername, adminPassword: values.adminPassword })}
      pending={isPending}
      confirmDiscard={false}
      submit={{
        label: t("factory-staff.approveSave"),
        pendingLabel: t("factory-staff.verifyingAndSaving"),
        testId: "button-confirm-attendance-admin-approval",
      }}
      otherErrors="caller"
      contentClassName="sm:max-w-md"
      contentTestId="dialog-attendance-admin-approval"
    >
      <FormTextField
        control={form.control}
        name="adminUsername"
        label={t("factory-staff.adminUsername")}
        required
        testId="input-attendance-admin-username"
        inputProps={{ autoComplete: "off", maxLength: 191 }}
      />
      <FormTextField
        control={form.control}
        name="adminPassword"
        label={t("factory-staff.adminPassword")}
        required
        testId="input-attendance-admin-password"
        inputProps={{ type: "password", autoComplete: "off" }}
      />
    </FormDialog>
  );
}
