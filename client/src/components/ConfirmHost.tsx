/**
 * App-wide replacement for the browser's blocking window.confirm/prompt.
 *
 * Mount <ConfirmHost /> once (App.tsx). Anywhere in the client:
 *
 *   if (await confirmAction({ title: "Delete this link?", tone: "destructive" })) ...
 *   const reason = await promptText({ title: "Reason", label: "Why?", minLength: 5 });
 *
 * Requests are queued and shown one at a time in the app's own dialog, so they
 * follow the theme, RTL layout and translations, and do not freeze the page.
 * When no host is mounted (isolated component tests), confirmAction resolves
 * false and promptText resolves null, the same as cancelling.
 */
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog, type ConfirmDialogTone } from "@/components/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";
import { shellText } from "@/i18n/catalog/shell";

export interface ConfirmActionOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: ConfirmDialogTone;
  /** The user must type this phrase exactly before confirming. */
  requirePhrase?: string;
  /**
   * Record data shown under the description (amounts, names, counts). Keep
   * `title` and `description` fixed sentences so they can be translated, and
   * put the values that change here.
   */
  details?: ReadonlyArray<{ label: string; value: string | number }>;
}

export interface PromptTextOptions {
  title: string;
  description?: string;
  label: string;
  confirmText?: string;
  cancelText?: string;
  /** Minimum length of the trimmed answer. */
  minLength?: number;
}

type HostRequest =
  | { id: number; kind: "confirm"; options: ConfirmActionOptions; resolve: (value: boolean) => void }
  | { id: number; kind: "prompt"; options: PromptTextOptions; resolve: (value: string | null) => void };

let enqueue: ((request: HostRequest) => void) | null = null;
let nextRequestId = 1;

/** True while a <ConfirmHost /> is mounted to answer confirmAction (always in the app). */
export function isConfirmHostMounted(): boolean {
  return enqueue !== null;
}

export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (!enqueue) {
      resolve(false);
      return;
    }
    enqueue({ id: nextRequestId++, kind: "confirm", options, resolve });
  });
}

/**
 * Asks before a one-click destructive action (delete, remove, cancel, reset).
 * The title and description are fixed, translated sentences; `confirmText`
 * names the action ("Delete", "Remove", "Confirm"). Resolves false when no
 * ConfirmHost is mounted, so the action never runs unconfirmed.
 */
export function confirmDestructive(confirmText: string, details?: ConfirmActionOptions["details"]): Promise<boolean> {
  return confirmAction({
    title: shellText("shell.areYouSure"),
    description: shellText("shell.thisActionCannotBe"),
    confirmText,
    tone: "destructive",
    details,
  });
}

export function promptText(options: PromptTextOptions): Promise<string | null> {
  return new Promise((resolve) => {
    if (!enqueue) {
      resolve(null);
      return;
    }
    enqueue({ id: nextRequestId++, kind: "prompt", options, resolve });
  });
}

export function ConfirmHost() {
  // Update the queue synchronously. A workspace transition can occur before
  // React renders a newly enqueued request or commits the next dialog.
  const pending = useRef<HostRequest[]>([]);
  const [current, setCurrent] = useState<HostRequest>();
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    const push = (request: HostRequest) => {
      if (pending.current.push(request) === 1) setCurrent(request);
    };
    const drain = () => {
      for (const request of pending.current.splice(0)) {
        if (request.kind === "confirm") request.resolve(false);
        else request.resolve(null);
      }
    };
    const cancelForTransition = () => {
      drain();
      setAnswer("");
      setCurrent(undefined);
    };
    enqueue = push;
    window.addEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, cancelForTransition);
    return () => {
      window.removeEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, cancelForTransition);
      if (enqueue === push) enqueue = null;
      drain();
    };
  }, []);

  if (!current) return null;

  const finish = (confirmed: boolean) => {
    // A delayed close from a previous dialog must never consume its successor.
    if (pending.current[0] !== current) return;
    if (confirmed && current.kind === "prompt" && answer.trim().length < (current.options.minLength ?? 1)) return;
    pending.current.shift();
    if (current.kind === "confirm") current.resolve(confirmed);
    else current.resolve(confirmed ? answer.trim() : null);
    setAnswer("");
    setCurrent(pending.current[0]);
  };

  if (current.kind === "confirm") {
    const { options } = current;
    return (
      <ConfirmDialog
        key={current.id}
        open
        onOpenChange={(open) => !open && finish(false)}
        title={options.title}
        description={options.description}
        confirmText={options.confirmText}
        cancelText={options.cancelText}
        tone={options.tone}
        requirePhrase={options.requirePhrase}
        onConfirm={() => finish(true)}
        data-testid="dialog-confirm-action"
      >
        {options.details && options.details.length > 0 ? (
          <dl
            className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md border bg-muted/40 p-3 text-sm"
            data-testid="confirm-action-details"
          >
            {options.details.map((detail, index) => (
              <div key={`${index}-${detail.label}`} className="contents">
                <dt className="text-muted-foreground wrap-break-word">{detail.label}</dt>
                <dd className="font-medium tabular-nums wrap-break-word">{detail.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </ConfirmDialog>
    );
  }

  const { options } = current;
  const tooShort = answer.trim().length < (options.minLength ?? 1);
  return (
    <ConfirmDialog
      key={current.id}
      open
      onOpenChange={(open) => !open && finish(false)}
      title={options.title}
      description={options.description}
      confirmText={options.confirmText}
      cancelText={options.cancelText}
      confirmDisabled={tooShort}
      onConfirm={() => finish(true)}
      data-testid="dialog-prompt-text"
    >
      <div className="space-y-2">
        <Label htmlFor="prompt-text-input">{options.label}</Label>
        <Input
          id="prompt-text-input"
          autoFocus
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          data-testid="input-prompt-text"
        />
      </div>
    </ConfirmDialog>
  );
}
