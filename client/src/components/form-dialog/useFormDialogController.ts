import * as React from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

import { confirmAction, isConfirmHostMounted } from "@/components/ConfirmHost";
import { applyServerFieldErrors } from "./serverFieldErrors";
import { formDialogText } from "@/i18n/catalog/form-dialog";

export const FORM_DIALOG_TEXT = {
  get submit() {
    return formDialogText("form-dialog.save");
  },
  pending: "Saving…",
  get cancel() {
    return formDialogText("form-dialog.cancel");
  },
  get discardTitle() {
    return formDialogText("form-dialog.discardUnsavedChanges");
  },
  get discardDescription() {
    return formDialogText("form-dialog.theChangesYouMade");
  },
  get discardConfirm() {
    return formDialogText("form-dialog.discard");
  },
  get discardCancel() {
    return formDialogText("form-dialog.keepEditing");
  },
  get failed() {
    return formDialogText("form-dialog.couldNotSave");
  },
} as const;

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string" && error.message) {
    return error.message;
  }
  return FORM_DIALOG_TEXT.failed;
}

const NON_SUBMITTING_INPUT_TYPES = ["button", "checkbox", "radio", "submit", "reset", "file"];

/** True when an Enter key press in the form should submit it. */
function isEnterSubmitKey(event: React.KeyboardEvent<HTMLFormElement>): boolean {
  const target = event.target as HTMLElement;
  return !(
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    !(target instanceof HTMLInputElement) ||
    NON_SUBMITTING_INPUT_TYPES.includes(target.type)
  );
}

interface FormDialogControllerOptions<T extends FieldValues> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: UseFormReturn<T>;
  onSubmit: (values: T) => unknown;
  resetValues?: T | (() => T);
  pending: boolean;
  submitDisabled: boolean;
  hideSubmit: boolean;
  confirmDiscard: boolean;
  serverFieldMap?: Readonly<Record<string, string>>;
  onSubmitError?: (error: unknown) => void;
  otherErrors: "inline" | "caller";
}

/** Reset-on-open, discard confirmation, submit and server-error handling behind FormDialog. */
export function useFormDialogController<T extends FieldValues>({
  open,
  onOpenChange,
  form,
  onSubmit,
  resetValues,
  pending,
  submitDisabled,
  hideSubmit,
  confirmDiscard,
  serverFieldMap,
  onSubmitError,
  otherErrors,
}: FormDialogControllerOptions<T>) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const busy = pending || form.formState.isSubmitting;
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

  const onFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.stopPropagation();
    void submit(event);
  };

  const onFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    // Enter in a text field submits even while the button is disabled for
    // invalid values (validation then shows every message), and does not
    // wait for the asynchronous validity check after a fast typist or a
    // barcode scanner.
    if (!isEnterSubmitKey(event)) return;
    event.preventDefault();
    if (!busy && !submitDisabled && !hideSubmit) void submit();
  };

  return { busy, formError, requestClose, onFormSubmit, onFormKeyDown };
}
