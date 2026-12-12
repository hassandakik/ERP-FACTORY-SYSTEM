import { ShieldCheck } from "lucide-react";
import { z } from "zod";

import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { FORM_MESSAGES, requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { AttendanceAdminCredentials } from "../attendanceEditPolicy";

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
  const form = useFormDialogForm(approvalSchema, EMPTY_APPROVAL);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" /> Admin approval required
        </span>
      }
      description={
        <>
          Earlier attendance is locked. An active Admin for this factory company must enter their own username and
          password to authorize this save.
          {dates.length > 0 && (
            <span className="mt-2 block font-medium">
              {dates.length === 1
                ? `Date: ${dates[0]}`
                : `${dates.length} earlier dates (${dates[0]} to ${dates[dates.length - 1]})`}
            </span>
          )}
        </>
      }
      resetValues={EMPTY_APPROVAL}
      onSubmit={(values) => onApprove({ adminUsername: values.adminUsername, adminPassword: values.adminPassword })}
      pending={isPending}
      confirmDiscard={false}
      submitLabel="Approve & save"
      pendingLabel="Verifying and saving…"
      otherErrors="caller"
      contentClassName="sm:max-w-md"
      contentTestId="dialog-attendance-admin-approval"
      submitTestId="button-confirm-attendance-admin-approval"
    >
      <FormTextField
        control={form.control}
        name="adminUsername"
        label="Admin username"
        required
        testId="input-attendance-admin-username"
        inputProps={{ autoComplete: "off", maxLength: 191 }}
      />
      <FormTextField
        control={form.control}
        name="adminPassword"
        label="Admin password"
        required
        testId="input-attendance-admin-password"
        inputProps={{ type: "password", autoComplete: "off" }}
      />
    </FormDialog>
  );
}
