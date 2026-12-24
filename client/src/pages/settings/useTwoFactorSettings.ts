import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import type { TwoFactorSettingsTextKey } from "@/i18n/twoFactorSettingsTranslations";

/** GET /api/auth/2fa/status. */
export interface TwoFactorStatus {
  enrolled: boolean;
  enabledAt: string | null;
  recoveryCodesRemaining: number;
  signInEnforced: boolean;
  requiredForAccount: boolean;
}

export interface TwoFactorSetupDetails {
  secret: string;
  otpauthUri: string;
}

/** A malformed answer; the card shows its translated "failed" text for it. */
class UnexpectedTwoFactorResponse extends Error {
  override name = "UnexpectedTwoFactorResponse";
}

/** Read the setup answer; anything else is an error, never a half-drawn step. */
export function readSetupDetails(body: unknown): TwoFactorSetupDetails {
  const value = (body ?? {}) as Partial<Record<keyof TwoFactorSetupDetails, unknown>>;
  if (typeof value.secret !== "string" || typeof value.otpauthUri !== "string") {
    throw new UnexpectedTwoFactorResponse();
  }
  return { secret: value.secret, otpauthUri: value.otpauthUri };
}

/** Read fresh recovery codes; anything else is an error. */
export function readRecoveryCodes(body: unknown): string[] {
  const codes = ((body ?? {}) as { recoveryCodes?: unknown }).recoveryCodes;
  if (!Array.isArray(codes) || !codes.every((code) => typeof code === "string")) {
    throw new UnexpectedTwoFactorResponse();
  }
  return codes;
}

/** What the card shows below the status: nothing, a step, or fresh recovery codes. */
export type TwoFactorPanel = "idle" | "setup" | "newCodes" | "remove" | "codes";

/** Maps a refusal to the message shown; "password" means the server wants a fresh password first. */
export function describeTwoFactorSettingsRefusal(error: unknown): TwoFactorSettingsTextKey | "password" {
  const code = getErrorDetails(error).code;
  if (code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED") return "password";
  if (code === "TWO_FACTOR_CODE_INVALID") return "wrongCode";
  if (code === "TWO_FACTOR_LOCKED") return "locked";
  if (code === "TWO_FACTOR_NOT_STARTED") return "expired";
  return "failed";
}

/** Runs one card action: shows its refusal, or asks for the password and replays it once confirmed. */
function useTwoFactorRunner(requestPassword: (retry: () => void) => void) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<TwoFactorSettingsTextKey | null>(null);
  const run = useCallback(
    async (action: () => Promise<void>) => {
      setPending(true);
      setMessage(null);
      try {
        await action();
      } catch (error) {
        const refusal = describeTwoFactorSettingsRefusal(error);
        if (refusal === "password") requestPassword(() => void run(action));
        else setMessage(refusal);
      } finally {
        setPending(false);
      }
    },
    [requestPassword]
  );
  return { pending, message, setMessage, run };
}

/** The open panel, the typed code, the setup being confirmed and the codes being shown. */
function useTwoFactorPanel(setMessage: (message: TwoFactorSettingsTextKey | null) => void) {
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<TwoFactorPanel>("idle");
  const [setup, setSetup] = useState<TwoFactorSetupDetails | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const open = useCallback(
    (next: TwoFactorPanel) => {
      setPanel(next);
      setCode("");
      setMessage(null);
      if (next !== "setup") setSetup(null);
    },
    [setMessage]
  );
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: [API.auth.twoFactorStatus.path] }),
    [queryClient]
  );
  const showCodes = useCallback(
    async (res: Response) => {
      setRecoveryCodes(readRecoveryCodes(await res.json()));
      open("codes");
      await refresh();
    },
    [open, refresh]
  );
  return { panel, open, setup, setSetup, recoveryCodes, setRecoveryCodes, code, setCode, refresh, showCodes };
}

const digitsOnly = (code: string) => ({ code: code.replace(/\s/g, "") });

/** A typed value that is all digits is an app code; anything else is a recovery code. */
const appCodeOrRecoveryCode = (typed: string) =>
  /^\d[\d\s]*$/.test(typed.trim()) ? digitsOnly(typed) : { recoveryCode: typed.trim() };

/**
 * State and actions for the two-step sign-in card. Every change needs proof of
 * the password from the last few minutes; when the server asks for it, the
 * action is replayed once the password dialog confirms.
 */
export function useTwoFactorSettings(requestPassword: (retry: () => void) => void) {
  const status = useQuery<TwoFactorStatus>({ queryKey: [API.auth.twoFactorStatus.path] });
  const runner = useTwoFactorRunner(requestPassword);
  const panel = useTwoFactorPanel(runner.setMessage);
  const { run } = runner;
  const { code, open, refresh, setSetup, setRecoveryCodes, showCodes } = panel;

  const startSetup = () =>
    run(async () => {
      setSetup(readSetupDetails(await (await apiRequest("POST", API.auth.twoFactorSetupStart.path)).json()));
      open("setup");
    });
  const confirmSetup = () =>
    run(async () => showCodes(await apiRequest("POST", API.auth.twoFactorSetupConfirm.path, digitsOnly(code))));
  const makeNewCodes = () =>
    run(async () => showCodes(await apiRequest("POST", API.auth.twoFactorRecoveryCodes.path, digitsOnly(code))));
  const remove = (onRemoved: () => void) =>
    run(async () => {
      await apiRequest("DELETE", API.auth.twoFactor.path, appCodeOrRecoveryCode(code));
      open("idle");
      await refresh();
      onRemoved();
    });
  const finishCodes = () => {
    setRecoveryCodes([]);
    open("idle");
  };

  return {
    ...panel,
    status: status.data,
    pending: runner.pending,
    message: runner.message,
    startSetup,
    confirmSetup,
    makeNewCodes,
    remove,
    finishCodes,
  };
}

export type TwoFactorSettingsState = ReturnType<typeof useTwoFactorSettings>;
