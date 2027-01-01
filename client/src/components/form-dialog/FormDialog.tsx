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
import { ErrorText } from "@/components/error-help/ErrorText";
import * as React from "react";
import type { FieldValues, SubmitErrorHandler, UseFormReturn } from "react-hook-form";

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
import { FORM_DIALOG_TEXT, useFormDialogController, type SubmitKey } from "./useFormDialogController";

export { FORM_DIALOG_TEXT };

/** The button that saves. */
export interface FormDialogSubmit {
  label?: React.ReactNode;
  pendingLabel?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  /** Extra reason to keep the button disabled (a value equal to the current one, a missing lookup). */
  disabled?: boolean;
  /** Keep the button pressable while values are invalid, so pressing it says what is missing. Default false. */
  whenInvalid?: boolean;
  /** Leave the button out (a view-only user looking at the values). */
  hidden?: boolean;
  testId?: string;
}

/** The button that closes without saving. */
export interface FormDialogCancel {
  label?: React.ReactNode;
  hidden?: boolean;
  testId?: string;
}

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
  submit?: FormDialogSubmit;
  cancel?: FormDialogCancel;
  /** An external pending flag (a mutation's isPending) on top of the submit's own promise. */
  pending?: boolean;
  /** Called with the invalid fields when a submit is refused, on top of the messages under them. */
  onInvalid?: SubmitErrorHandler<T>;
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
  /** Runs before Escape closes the dialog; preventDefault keeps it open (Escape first ends an inline edit). */
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  /**
   * Which key press submits: "enter" (default) in a text field, "ctrl-enter" from
   * anywhere in the form, or "none" when only the button may save (a list of amounts, a step that posts money):
   * Enter then only ends the typing.
   */
  submitKey?: SubmitKey;
  contentClassName?: string;
  bodyClassName?: string;
  contentTestId?: string;
  formTestId?: string;
}

const PHONE_SHEET_CLASS =
  "min-h-[calc(var(--erp-visual-viewport-height,var(--app-viewport-height,100dvh))-0.75rem)] content-start";

function FormDialogHeading({ title, description }: { title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      {description ? <DialogDescription>{description}</DialogDescription> : null}
    </DialogHeader>
  );
}

function FormDialogFeedback({ formError, invalid }: { formError: string | null; invalid: boolean }) {
  if (formError) {
    return (
      <ErrorText
        role="alert"
        className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive wrap-break-word"
        data-testid="form-dialog-error"
        data-i18n-ui=""
      >
        {formError}
      </ErrorText>
    );
  }
  if (invalid) {
    return (
      <p className="sr-only" role="status" data-i18n-ui="">
        {FORM_MESSAGES.invalidForm}
      </p>
    );
  }
  return null;
}

interface FormDialogActionsProps {
  extraActions?: React.ReactNode;
  submit: FormDialogSubmit;
  cancel: FormDialogCancel;
  busy: boolean;
  invalid: boolean;
  onCancel: () => void;
}

function FormDialogActions({ extraActions, submit, cancel, busy, invalid, onCancel }: FormDialogActionsProps) {
  return (
    <DialogFooter>
      {extraActions}
      {cancel.hidden ? null : (
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy} data-testid={cancel.testId}>
          {cancel.label ?? FORM_DIALOG_TEXT.cancel}
        </Button>
      )}
      {submit.hidden ? null : (
        <FormSubmitButton
          pending={busy}
          pendingLabel={submit.pendingLabel ?? FORM_DIALOG_TEXT.pending}
          variant={submit.variant}
          disabled={submit.disabled || (invalid && !submit.whenInvalid)}
          data-testid={submit.testId}
        >
          {submit.label ?? FORM_DIALOG_TEXT.submit}
        </FormSubmitButton>
      )}
    </DialogFooter>
  );
}

/** On a phone the dialog fills the screen above the keyboard. */
export function FormDialog<T extends FieldValues>({
  open,
  onOpenChange,
  form,
  onSubmit,
  title,
  description,
  children,
  resetValues,
  submit = {},
  cancel = {},
  pending = false,
  onInvalid,
  confirmDiscard = true,
  serverFieldMap,
  onSubmitError,
  otherErrors = "inline",
  extraActions,
  onEscapeKeyDown,
  submitKey = "enter",
  contentClassName,
  bodyClassName,
  contentTestId,
  formTestId,
}: FormDialogProps<T>) {
  const sheet = usePhoneSheet();
  const formId = React.useId();
  const { isSubmitted, isValid, isDirty } = form.formState;
  const { busy, formError, requestClose, onFormSubmit, onFormKeyDown } = useFormDialogController({
    open,
    onOpenChange,
    form,
    onSubmit,
    onInvalid,
    resetValues,
    pending,
    submitDisabled: submit.disabled ?? false,
    hideSubmit: submit.hidden ?? false,
    submitKey,
    confirmDiscard,
    serverFieldMap,
    onSubmitError,
    otherErrors,
  });

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : void requestClose())}>
      <DialogContent
        className={cn(sheet && PHONE_SHEET_CLASS, contentClassName)}
        onEscapeKeyDown={onEscapeKeyDown}
        onKeyDown={onFormKeyDown}
        data-testid={contentTestId}
        data-form-dialog="true"
        data-dirty={isDirty ? "true" : undefined}
      >
        <FormDialogHeading title={title} description={description} />
        <Form {...form}>
          <form
            id={formId}
            noValidate
            onSubmit={onFormSubmit}
            className="grid min-w-0 gap-4"
            data-testid={formTestId}
            aria-busy={busy || undefined}
          >
            <div className={cn("grid min-w-0 gap-4", bodyClassName)}>{children}</div>
            <FormDialogFeedback formError={formError} invalid={isSubmitted && !isValid} />
            <FormDialogActions
              {...{ extraActions, submit, cancel, busy }}
              invalid={!isValid}
              onCancel={() => void requestClose()}
            />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
