import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useLayoutEffect, useEffect, useId, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ConfirmationPhraseField } from "@/components/ConfirmationPhraseField";
import { cn } from "@/lib/utils";
import { AlertTriangle, Loader2, type LucideIcon } from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export type ConfirmDialogTone = "default" | "destructive" | "warning";

export interface ConfirmDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  confirmButtonTestId?: string;
  cancelButtonTestId?: string;
  cancelText?: string;
  tone?: ConfirmDialogTone;
  icon?: LucideIcon;
  requirePhrase?: string;
  doubleConfirm?: { title: string; description?: React.ReactNode; confirmText?: string };
  loading?: boolean;
  confirmDisabled?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  /** Restore a programmatic opener on cancellation; successful handoffs keep their own focus. */
  returnFocusOnCancel?: boolean;
  "data-testid"?: string;
}

function primaryButtonClassName(tone: ConfirmDialogTone, showSecond: boolean) {
  if (tone === "destructive" || showSecond) return "bg-destructive text-destructive-foreground hover:bg-destructive/90";
  return tone === "warning" ? "bg-warning text-warning-foreground hover:bg-warning/90" : "";
}

export function ConfirmDialog({
  open: controlledOpen,
  onOpenChange,
  trigger,
  title,
  description,
  confirmText = "Confirm",
  confirmButtonTestId = "button-confirm-confirm",
  cancelButtonTestId = "button-confirm-cancel",
  cancelText = "Cancel",
  tone = "default",
  icon: Icon,
  requirePhrase,
  doubleConfirm,
  loading: externalLoading,
  confirmDisabled,
  children,
  onConfirm,
  onCancel,
  returnFocusOnCancel = false,
  "data-testid": testId,
}: ConfirmDialogProps) {
  const { t } = useModuleTranslation(shellCatalog);
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? !!controlledOpen : uncontrolledOpen;
  const openerRef = useRef<HTMLElement | null>(null);
  const restoreCancelFocusRef = useRef(false);
  const setOpen = (value: boolean, reason: "cancel" | "confirm" = "cancel") => {
    restoreCancelFocusRef.current = !value && returnFocusOnCancel && reason === "cancel";
    if (!isControlled) setUncontrolledOpen(value);
    onOpenChange?.(value);
  };

  const {
    stage,
    setStage,
    phrase,
    setPhrase,
    phraseInputId,
    busy,
    setBusy,
    pendingRef,
    confirmError,
    setConfirmError,
    titleRef,
    errorRef,
    session,
  } = useConfirmationSession(open);

  const isLoading = busy || !!externalLoading;
  const phraseMatches = !requirePhrase || phrase.trim() === requirePhrase.trim();

  const primaryBlocked = () => !phraseMatches || isLoading || confirmDisabled || pendingRef.current;
  const handlePrimary = async (event: React.MouseEvent | React.SyntheticEvent) => {
    event.preventDefault();
    if (primaryBlocked()) return;
    if (doubleConfirm && stage === 1) {
      setConfirmError(null);
      setStage(2);
      return;
    }
    // A ref locks immediately: state alone cannot stop two clicks before React rerenders.
    const started = session.current;
    pendingRef.current = true;
    setConfirmError(null);
    setBusy(true);
    try {
      await onConfirm();
      if (started === session.current) setOpen(false, "confirm");
    } catch (error) {
      // Keep the confirmation open on failure. Callers may also surface a toast.
      if (started !== session.current) return;
      setConfirmError(confirmationErrorMessage(error));
    } finally {
      if (started === session.current) {
        pendingRef.current = false;
        setBusy(false);
      }
    }
  };

  const handleCancel = () => {
    if (isLoading || pendingRef.current) return;
    onCancel?.();
    setOpen(false);
  };

  const ResolvedIcon = Icon ?? (tone === "destructive" || tone === "warning" ? AlertTriangle : null);
  const second = stage === 2 ? doubleConfirm : undefined;
  const showSecond = !!second;
  const headerTitle = second ? second.title : title;
  const headerDescription = second ? second.description : description;
  const primaryLabel = second ? (second.confirmText ?? confirmText) : confirmText;

  const primaryClassName = primaryButtonClassName(tone, showSecond);

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isLoading || pendingRef.current) return;
        if (nextOpen) setOpen(true);
        else handleCancel();
      }}
    >
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent
        onOpenAutoFocus={() => {
          openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          restoreCancelFocusRef.current = false;
        }}
        onCloseAutoFocus={(event) => {
          if (restoreCancelFocusRef.current && openerRef.current?.isConnected) {
            event.preventDefault();
            openerRef.current.focus({ preventScroll: true });
          }
        }}
        data-testid={testId ?? "dialog-confirm"}
        aria-busy={isLoading ? "true" : undefined}
        className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-lg overflow-hidden p-0"
      >
        <div className="overflow-y-auto p-5 sm:p-6">
          <AlertDialogHeader>
            <div className="flex min-w-0 items-start gap-3">
              {ResolvedIcon && (
                <div
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                    tone === "destructive" && "bg-destructive-soft text-destructive-soft-foreground",
                    tone === "warning" && "bg-warning-soft text-warning-soft-foreground",
                    tone === "default" && "bg-primary/10 text-primary"
                  )}
                >
                  <ResolvedIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 flex-1 text-start">
                <AlertDialogTitle ref={titleRef} tabIndex={-1} className="wrap-break-word focus-visible:outline-hidden">
                  {headerTitle}
                </AlertDialogTitle>
                {headerDescription ? (
                  <AlertDialogDescription className="mt-1 whitespace-pre-line wrap-break-word leading-5">
                    {headerDescription}
                  </AlertDialogDescription>
                ) : (
                  <AlertDialogDescription className="sr-only">{t("shell.reviewDetailsConfirm")}</AlertDialogDescription>
                )}
              </div>
            </div>
          </AlertDialogHeader>

          {!showSecond && children && <div className="mt-4 min-w-0 space-y-3">{children}</div>}
          {confirmError && (
            <p
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              className="mt-4 text-sm text-destructive focus-visible:outline-hidden"
              data-testid="text-confirm-error"
            >
              {confirmError}
              <ErrorHelpButton />
            </p>
          )}

          {!showSecond && requirePhrase && (
            <ConfirmationPhraseField
              id={phraseInputId}
              phrase={requirePhrase}
              value={phrase}
              onChange={setPhrase}
              disabled={isLoading}
              testId="input-confirm-phrase"
            />
          )}
        </div>

        <AlertDialogFooter className="border-t bg-muted/20 p-4 sm:flex-row sm:justify-end sm:px-6">
          <AlertDialogCancel
            onClick={(event) => {
              event.preventDefault();
              handleCancel();
            }}
            disabled={isLoading}
            className="w-full sm:w-auto"
            data-testid={cancelButtonTestId}
          >
            {cancelText}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={voidAsync(handlePrimary)}
            disabled={isLoading || !phraseMatches || !!confirmDisabled}
            data-testid={confirmButtonTestId}
            className={cn("w-full sm:w-auto", primaryClassName)}
          >
            {isLoading ? (
              <>
                <Loader2 className="me-2 h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                {t("shell.working")}
              </>
            ) : (
              primaryLabel
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function useConfirmationSession(open: boolean) {
  const [stage, setStage] = useState<1 | 2>(1);
  const [phrase, setPhrase] = useState("");
  const phraseInputId = `confirm-phrase-${useId()}`;
  const [busy, setBusy] = useState(false);
  const pendingRef = useRef(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);

  const session = useRef(0);
  useLayoutEffect(() => {
    // Ignore completions from an earlier opening of this controlled dialog.
    return () => {
      session.current += 1;
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) {
      setStage(1);
      setPhrase("");
      setBusy(false);
      setConfirmError(null);
      pendingRef.current = false;
    }
  }, [open]);

  // Announce the second confirmation stage and refocus after an async failure.
  // Neither transition closes the Radix focus trap.
  useEffect(() => {
    if (open && stage === 2) titleRef.current?.focus({ preventScroll: true });
  }, [open, stage]);
  useEffect(() => {
    if (open && confirmError) errorRef.current?.focus({ preventScroll: true });
  }, [open, confirmError]);
  return {
    stage,
    setStage,
    phrase,
    setPhrase,
    phraseInputId,
    busy,
    setBusy,
    pendingRef,
    confirmError,
    setConfirmError,
    titleRef,
    errorRef,
    session,
  };
}

function confirmationErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Action failed. Please try again.";
}
