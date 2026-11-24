// Extracted from ./useRemoteMouseCommandQueue.ts
import type { RefObject } from "react";
import {
  applyRemoteControlRateLimit,
  isRemoteControlRateLimitError,
  type RemoteControlRateGate,
} from "@/hooks/remote-control-command-flow";
import { RemoteControlRealtimeError } from "@/lib/remote-control-session-transport";

type Translate = (text: string) => string;

/** The message for a non-executed mouse result, or null once it executed. */
export function mouseErrorMessageForReason(reason: string | null, status: string, t: Translate): string | null {
  if (status === "executed") return null;
  const messages: Record<string, string> = {
    "protected-element": t("That control is protected and cannot be activated remotely."),
    "action-not-allowlisted": t(
      "This control isn't on the allowlist — it needs a data-remote-control-action from the registry."
    ),
    "frame-point-offscreen": t(
      "That part of the screen has scrolled out of view. Wait for a fresh frame and try again."
    ),
    "invalid-coordinates": t("Click position is outside the screen image."),
    "no-target": t("No element at that position."),
    "no-clickable-target": t("No clickable control at that position."),
    "click-failed": t("Click failed to activate the control."),
    "empty-scroll": t("Empty scroll ignored."),
    "command-timeout": t("Command timed out — the employee tab didn't respond."),
    "duplicate-command": t("Duplicate command ignored."),
  };
  if (reason && Object.hasOwn(messages, reason)) return messages[reason];
  if (reason) return t(`Action ${status}: ${reason}`);
  return t(status === "blocked" ? "That control is protected and cannot be activated remotely." : "Action ignored.");
}

export interface MouseCommandErrorContext {
  rateGateRef: RefObject<RemoteControlRateGate>;
  setPasswordOpen: (open: boolean) => void;
  refreshSession: () => Promise<unknown>;
  setError: (message: string | null) => void;
  t: Translate;
}

/**
 * Rate limits and a not-ready transport only slow the queue down; a missing
 * mouse authorization reopens the password prompt. Anything else is shown.
 */
export function handleMouseCommandError(requestError: unknown, context: MouseCommandErrorContext): void {
  const { rateGateRef, t } = context;
  if (requestError instanceof RemoteControlRealtimeError) {
    if (isRemoteControlRateLimitError(requestError)) {
      rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), requestError.retryAfterMs);
      return;
    }
    if (requestError.code === "TRANSPORT_NOT_READY" || requestError.code === "TRANSPORT_DISCONNECTED") {
      rateGateRef.current = applyRemoteControlRateLimit(rateGateRef.current, Date.now(), 300);
      return;
    }
    if (requestError.status === 428 || requestError.code === "MOUSE_AUTHORIZATION_REQUIRED") {
      context.setPasswordOpen(true);
      void context.refreshSession().catch(() => undefined);
    }
  }
  context.setError(requestError instanceof Error ? t(requestError.message) : t("Mouse command failed."));
}
