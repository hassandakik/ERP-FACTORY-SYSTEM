import * as React from "react";
import type { FieldValues, SubmitErrorHandler, UseFormReturn } from "react-hook-form";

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
function isEnterSubmitKey(event: React.KeyboardEvent<HTMLElement>): boolean {
  const target = event.target as HTMLElement;
  return !(
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    !(target instanceof HTMLInputElement) ||
    NON_SUBMITTING_INPUT_TYPES.includes(target.type)
  );
}

/**
 * True when the browser submitted because of a button that never said type="submit". HTML makes such a
 * button submit the form it stands in, so "Select all" or an opened detail would save the dialog.
 */
function isPlainButtonSubmit(event: Event): boolean {
  const submitter = event instanceof SubmitEvent ? event.submitter : null;
  return submitter !== null && submitter.getAttribute("type") !== "submit";
}

export type SubmitKey = "enter" | "ctrl-enter" | "none";

/** What a key press in the form does: submit it, only stop the browser's own submit, or nothing. */
function submitKeyAction(event: React.KeyboardEvent<HTMLElement>, submitKey: SubmitKey) {
  if (submitKey === "ctrl-enter" && event.key === "Enter" && event.ctrlKey) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return "none";
    return event.repeat ? "stop" : "submit";
  }
  if (!isEnterSubmitKey(event)) return "none";
  return submitKey === "enter" ? "submit" : "stop";
}

interface FormDialogControllerOptions<T extends FieldValues> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: UseFormReturn<T>;
  onSubmit: (values: T) => unknown;
  onInvalid?: SubmitErrorHandler<T>;
  resetValues?: T | (() => T);
  pending: boolean;
  submitDisabled: boolean;
  hideSubmit: boolean;
  submitKey: SubmitKey;
  confirmDiscard: boolean;
  serverFieldMap?: Readonly<Record<string, string>>;
  onSubmitError?: (error: unknown) => void;
  otherErrors: "inline" | "caller";
}

const confirmDiscardChanges = () =>
  confirmAction({
    title: FORM_DIALOG_TEXT.discardTitle,
    description: FORM_DIALOG_TEXT.discardDescription,
    confirmText: FORM_DIALOG_TEXT.discardConfirm,
    cancelText: FORM_DIALOG_TEXT.discardCancel,
    tone: "destructive",
  });

/**
 * The form's own starting values when a save has replaced them; undefined keeps
 * the current ones, which the page may have set itself just before opening.
 */
function startingValues<T extends FieldValues>(form: UseFormReturn<T>, savedDefaults: unknown): T | undefined {
  if (savedDefaults === null || form.control._defaultValues !== savedDefaults) return undefined;
  const own = form.control._options.defaultValues;
  return typeof own === "function" ? undefined : (own as T | undefined);
}

/** Every opening starts from the given values, without an earlier message. */
function useFreshValuesOnOpen<T extends FieldValues>(
  form: FormDialogControllerOptions<T>["form"],
  open: boolean,
  resetValues: FormDialogControllerOptions<T>["resetValues"],
  setFormError: (message: string | null) => void
) {
  // The defaults a save left behind: they are the last entry, not where the next one starts.
  const savedDefaults = React.useRef<unknown>(null);
  const wasOpen = React.useRef(false);
  const resetRef = React.useRef(resetValues);
  resetRef.current = resetValues;

  React.useEffect(() => {
    if (open && !wasOpen.current) {
      const next = resetRef.current;
      form.reset(
        typeof next === "function" ? (next as () => T)() : (next ?? startingValues(form, savedDefaults.current))
      );
      savedDefaults.current = null;
      // reset() keeps the old isValid when given values; re-check them (without
      // showing errors) so a prefilled edit form can be saved straight away.
      void form.control._setValid(true);
      setFormError(null);
    }
    wasOpen.current = open;
  }, [open, form, setFormError]);

  /** Saved: what is in the form is no longer "unsaved changes". */
  return (values: T) => {
    form.reset(values, { keepValues: true });
    savedDefaults.current = form.control._defaultValues;
  };
}

/** Reset-on-open, discard confirmation, submit and server-error handling behind FormDialog. */
export function useFormDialogController<T extends FieldValues>({
  open,
  onOpenChange,
  form,
  onSubmit,
  onInvalid,
  resetValues,
  pending,
  submitDisabled,
  hideSubmit,
  submitKey,
  confirmDiscard,
  serverFieldMap,
  onSubmitError,
  otherErrors,
}: FormDialogControllerOptions<T>) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const busy = pending || form.formState.isSubmitting;
  const markSaved = useFreshValuesOnOpen(form, open, resetValues, setFormError);

  const requestClose = React.useCallback(async () => {
    if (busy) return;
    if (confirmDiscard && form.formState.isDirty && isConfirmHostMounted()) {
      if (!(await confirmDiscardChanges())) return;
    }
    onOpenChange(false);
  }, [busy, confirmDiscard, form, onOpenChange]);

  const submit = form.handleSubmit(
    async (values) => {
      setFormError(null);
      try {
        await onSubmit(values);
        markSaved(values);
      } catch (error) {
        const { applied, unmatched } = applyServerFieldErrors(form, error, serverFieldMap);
        if (otherErrors === "inline" && (applied === 0 || unmatched.length > 0)) {
          setFormError(unmatched.length > 0 ? unmatched.map((issue) => issue.message).join(" ") : errorMessage(error));
        }
        onSubmitError?.(error);
      }
    },
    (errors) => {
      setFormError(null);
      onInvalid?.(errors);
    }
  );

  const onFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.stopPropagation();
    if (isPlainButtonSubmit(event.nativeEvent)) return event.preventDefault();
    void submit(event);
  };

  const onFormKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    // Enter in a text field submits even while the button is disabled for
    // invalid values (validation then shows every message), and does not
    // wait for the asynchronous validity check after a fast typist or a
    // barcode scanner.
    const action = submitKeyAction(event, submitKey);
    if (action === "none") return;
    event.preventDefault();
    if (action === "submit" && !busy && !submitDisabled && !hideSubmit) void submit();
  };

  return { busy, formError, requestClose, onFormSubmit, onFormKeyDown };
}
