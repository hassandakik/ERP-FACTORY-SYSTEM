/**
 * FormDialog — the one dialog-form pattern (system audit 2026-12-09, item 2.16).
 *
 *   const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues });
 *   <FormDialog open={open} onOpenChange={setOpen} form={form} title="Rename"
 *     resetValues={{ name: current.name }}
 *     onSubmit={async (values) => { await rename.mutateAsync(values); setOpen(false); }}>
 *     <FormTextField control={form.control} name="name" label="Name" testId="input-name" />
 *   </FormDialog>
 *
 * It gives every dialog form the same behaviour:
 * - a real <form>: Enter in a field submits, zod validation runs first and each message
 *   sits under its field (aria-invalid, aria-describedby), focus goes to the
 *   first invalid field;
 * - the submit button is disabled while the submit is pending and while the
 *   values are invalid (messages appear as each field is left);
 * - a refused write's 400/422 field errors are put on the matching fields;
 *   any other error is shown above the actions (role="alert"), unless the
 *   caller already reports it (otherErrors="caller", a mutation's toast);
 * - closing with unsaved changes (Escape, the X, outside click, Cancel) asks
 *   "Discard unsaved changes?" through the app's ConfirmHost;
 * - on phones (inside PhoneSheetDialogs) it opens as a full-height sheet with
 *   the actions pinned above the keyboard.
 * Text is plain English; i18n/formDialogTranslations.ts holds Arabic and French.
 */
import * as React from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

import { confirmAction, isConfirmHostMounted } from "@/components/ConfirmHost";
import { FormSubmitButton } from "@/components/FormSubmitButton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { usePhoneSheet } from "@/components/ui/phone-sheet";
import { cn } from "@/lib/utils";
import { FORM_MESSAGES } from "./formSchemas";
import { applyServerFieldErrors } from "./serverFieldErrors";

export const FORM_DIALOG_TEXT = {
  submit: "Save",
  pending: "Saving…",
  cancel: "Cancel",
  discardTitle: "Discard unsaved changes?",
  discardDescription: "The changes you made in this form will be lost.",
  discardConfirm: "Discard",
  discardCancel: "Keep editing",
  failed: "Could not save.",
} as const;

export interface FormDialogProps<T extends FieldValues> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: UseFormReturn<T>;
  /** Runs with the validated values. Throw (or reject) to keep the dialog open and show the error. */
  onSubmit: (values: T) => unknown;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Values the form is reset to each time the dialog opens. */
  resetValues?: T | (() => T);
  submitLabel?: React.ReactNode;
  pendingLabel?: string;
  cancelLabel?: React.ReactNode;
  /** An external pending flag (a mutation's isPending) on top of the submit's own promise. */
  pending?: boolean;
  /** Extra reason to keep the submit button disabled (a value equal to the current one, a missing lookup). */
  submitDisabled?: boolean;
  submitVariant?: React.ComponentProps<typeof Button>["variant"];
  /** Ask before closing with unsaved changes (default true). */
  confirmDiscard?: boolean;
  /** Server paths whose form field has another name. */
  serverFieldMap?: Readonly<Record<string, string>>;
  /** Called with errors no field took. */
  onSubmitError?: (error: unknown) => void;
  /**
   * Where an error that no field takes is shown: "inline" (default) above the
   * actions, or "caller" when the submit's own error handling (a mutation's
   * onError toast) already tells the user.
   */
  otherErrors?: "inline" | "caller";
  /** Actions rendered before Cancel (secondary buttons). */
  extraActions?: React.ReactNode;
  hideCancel?: boolean;
  /** Leave out the submit button (a view-only user looking at the values). */
  hideSubmit?: boolean;
  contentClassName?: string;
  bodyClassName?: string;
  contentTestId?: string;
  formTestId?: string;
  submitTestId?: string;
  cancelTestId?: string;
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string" && error.message) {
    return error.message;
  }
  return FORM_DIALOG_TEXT.failed;
}

export function FormDialog<T extends FieldValues>({
  open,
  onOpenChange,
  form,
  onSubmit,
  title,
  description,
  children,
  resetValues,
  submitLabel = FORM_DIALOG_TEXT.submit,
  pendingLabel = FORM_DIALOG_TEXT.pending,
  cancelLabel = FORM_DIALOG_TEXT.cancel,
  pending = false,
  submitDisabled = false,
  submitVariant,
  confirmDiscard = true,
  serverFieldMap,
  onSubmitError,
  otherErrors = "inline",
  extraActions,
  hideCancel = false,
  hideSubmit = false,
  contentClassName,
  bodyClassName,
  contentTestId,
  formTestId,
  submitTestId,
  cancelTestId,
}: FormDialogProps<T>) {
  const sheet = usePhoneSheet();
  const formId = React.useId();
  const [formError, setFormError] = React.useState<string | null>(null);
  const { isSubmitting, isSubmitted, isValid, isDirty } = form.formState;
  const busy = pending || isSubmitting;
  const wasOpen = React.useRef(false);
  const resetRef = React.useRef(resetValues);
  resetRef.current = resetValues;

  React.useEffect(() => {
    if (open && !wasOpen.current) {
      const next = resetRef.current;
      form.reset(typeof next === "function" ? (next as () => T)() : next);
      // reset() keeps the old isValid when given values; re-check them (without
      // showing errors) so a prefilled edit form can be saved straight away.
      void form.control._setValid(true);
      setFormError(null);
    }
    wasOpen.current = open;
  }, [open, form]);

  const requestClose = React.useCallback(async () => {
    if (busy) return;
    if (confirmDiscard && form.formState.isDirty && isConfirmHostMounted()) {
      const discard = await confirmAction({
        title: FORM_DIALOG_TEXT.discardTitle,
        description: FORM_DIALOG_TEXT.discardDescription,
        confirmText: FORM_DIALOG_TEXT.discardConfirm,
        cancelText: FORM_DIALOG_TEXT.discardCancel,
        tone: "destructive",
      });
      if (!discard) return;
    }
    onOpenChange(false);
  }, [busy, confirmDiscard, form, onOpenChange]);

  const submit = form.handleSubmit(
    async (values) => {
      setFormError(null);
      try {
        await onSubmit(values);
        // Saved: what is in the form is no longer "unsaved changes".
        form.reset(values, { keepValues: true });
      } catch (error) {
        const { applied, unmatched } = applyServerFieldErrors(form, error, serverFieldMap);
        if (otherErrors === "inline" && (applied === 0 || unmatched.length > 0)) {
          setFormError(unmatched.length > 0 ? unmatched.map((issue) => issue.message).join(" ") : errorMessage(error));
        }
        onSubmitError?.(error);
      }
    },
    () => setFormError(null)
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : void requestClose())}>
      <DialogContent
        className={cn(
          sheet &&
            "min-h-[calc(var(--erp-visual-viewport-height,var(--app-viewport-height,100dvh))-0.75rem)] content-start",
          contentClassName
        )}
        data-testid={contentTestId}
        data-form-dialog="true"
        data-dirty={isDirty ? "true" : undefined}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <Form {...form}>
          <form
            id={formId}
            noValidate
            onSubmit={(event) => {
              event.stopPropagation();
              void submit(event);
            }}
            onKeyDown={(event) => {
              // Enter in a text field submits even while the button is disabled for
              // invalid values (validation then shows every message), and does not
              // wait for the asynchronous validity check after a fast typist or a
              // barcode scanner.
              const target = event.target as HTMLElement;
              if (
                event.key !== "Enter" ||
                event.defaultPrevented ||
                event.nativeEvent.isComposing ||
                !(target instanceof HTMLInputElement) ||
                ["button", "checkbox", "radio", "submit", "reset", "file"].includes(target.type)
              ) {
                return;
              }
              event.preventDefault();
              if (!busy && !submitDisabled && !hideSubmit) void submit();
            }}
            className="grid min-w-0 gap-4"
            data-testid={formTestId}
            aria-busy={busy || undefined}
          >
            <div className={cn("grid min-w-0 gap-4", bodyClassName)}>{children}</div>
            {formError ? (
              <p
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive wrap-break-word"
                data-testid="form-dialog-error"
                data-i18n-ui=""
              >
                {formError}
              </p>
            ) : isSubmitted && !isValid ? (
              <p className="sr-only" role="status" data-i18n-ui="">
                {FORM_MESSAGES.invalidForm}
              </p>
            ) : null}
            <DialogFooter>
              {extraActions}
              {hideCancel ? null : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void requestClose()}
                  disabled={busy}
                  data-testid={cancelTestId}
                >
                  {cancelLabel}
                </Button>
              )}
              {hideSubmit ? null : (
                <FormSubmitButton
                  pending={busy}
                  pendingLabel={pendingLabel}
                  variant={submitVariant}
                  disabled={submitDisabled || !isValid}
                  data-testid={submitTestId}
                >
                  {submitLabel}
                </FormSubmitButton>
              )}
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
