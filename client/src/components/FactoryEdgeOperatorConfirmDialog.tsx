import { ErrorText } from "@/components/error-help/ErrorText";
import { z } from "zod";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";

export const OPERATOR_REASON_MIN = 10;

/** Machine code from a failed operator request (shown to the operator as is). */
export function operatorErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^[A-Z0-9_]+$/.test(code)) return code;
  const text = error instanceof Error ? error.message : String(error);
  return /"code":"([A-Z0-9_]+)"/.exec(text)?.[1] ?? "EDGE_OPERATOR_REQUEST_FAILED";
}

const operatorSchema = z.object({ reason: z.string(), password: z.string() });
const NOTHING_TYPED = { reason: "", password: "" };

/**
 * Reason + password confirmation for the Phase 10 operator buttons. The
 * password is sent once with the request and never kept.
 */
export function FactoryEdgeOperatorConfirmDialog({
  open,
  title,
  description,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (input: { reason: string; password: string }) => void;
}) {
  const form = useFormDialogForm(operatorSchema, NOTHING_TYPED);
  const { reason, password } = form.watch();
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);
  const ready = reason.trim().length >= OPERATOR_REASON_MIN && password.length > 0;
  const close = () => {
    form.reset(NOTHING_TYPED);
    onCancel();
  };
  return (
    <FormDialog
      open={open}
      title={title}
      description={description}
      contentTestId="factory-edge-operator-confirm"
      bodyClassName="gap-3"
      form={form}
      resetValues={() => form.getValues()}
      onOpenChange={(next) => !next && close()}
      onSubmit={(values) => {
        onConfirm({ reason: values.reason.trim(), password: values.password });
        form.setValue("password", "");
      }}
      confirmDiscard={false}
      submitKey="none"
      pending={pending}
      submit={{
        pendingLabel: t("edge.operator.confirm"),
        disabled: !ready,
        label: t("edge.operator.confirm"),
        testId: "button-edge-operator-confirm",
      }}
      cancel={{ label: t("edge.operator.cancel"), testId: "button-edge-operator-cancel" }}
    >
      <FormTextareaField
        control={form.control}
        name="reason"
        label={t("edge.operator.reason")}
        description={t("edge.operator.reasonHint")}
        textareaProps={{ maxLength: 500 }}
        testId="input-edge-operator-reason"
      />
      <FormTextField
        control={form.control}
        name="password"
        label={t("edge.operator.password")}
        inputProps={{ type: "password", autoComplete: "current-password" }}
        testId="input-edge-operator-password"
      />
      {error && (
        <ErrorText role="alert" className="text-xs text-destructive" data-testid="text-edge-operator-error">
          {t("edge.operator.actionFailed")}: {error}
        </ErrorText>
      )}
    </FormDialog>
  );
}
