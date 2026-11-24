// Extracted from ./useRemoteMouseControlSession.ts
import { useCallback } from "react";
import { RemoteControllerRequestError, remoteControllerRequestJson } from "@/components/RemoteControllerSessionContext";

type Translate = (value: string) => string;

/** POST to one of the session's authorization endpoints (grant or revoke). */
function postSessionAuthorization(sessionId: string, action: string) {
  return remoteControllerRequestJson(`/api/screen-feed/control/sessions/${encodeURIComponent(sessionId)}/${action}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

/** A server request for password confirmation opens the prompt; any other failure is shown. */
function reportEnableError(
  requestError: unknown,
  setPasswordOpen: (open: boolean) => void,
  setError: (error: string | null) => void,
  t: Translate
) {
  if (
    requestError instanceof RemoteControllerRequestError &&
    (requestError.status === 428 || requestError.code === "PASSWORD_CONFIRMATION_REQUIRED")
  ) {
    setPasswordOpen(true);
  } else {
    setError(requestError instanceof Error ? t(requestError.message) : t("Unable to enable mouse control."));
  }
}

/**
 * Grant whichever of mouse and keyboard control is not active yet. Do not
 * leave a newly activated mouse session on when keyboard is blocked: the
 * mouse grant made here is revoked before the error is rethrown.
 */
async function grantCombinedAuthorizations(
  sessionId: string,
  controlEnabled: boolean,
  keyboardActive: boolean,
  refreshSession: () => Promise<unknown>
): Promise<void> {
  let mouseGrantedHere = false;
  try {
    if (!controlEnabled) {
      await postSessionAuthorization(sessionId, "mouse-authorization");
      mouseGrantedHere = true;
    }
    if (!keyboardActive) {
      await postSessionAuthorization(sessionId, "keyboard-authorization");
    }
    await refreshSession();
  } catch (error) {
    if (mouseGrantedHere) {
      await postSessionAuthorization(sessionId, "mouse-authorization/revoke").catch(() => undefined);
    }
    await refreshSession().catch(() => undefined);
    throw error;
  }
}

export interface RemoteMouseAuthorizationOptions {
  busy: boolean;
  controlEnabled: boolean;
  keyboardActive: boolean;
  password: string;
  refreshSession: () => Promise<unknown>;
  sessionId: string | null;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  setLastResult: (result: null) => void;
  setPassword: (password: string) => void;
  setPasswordOpen: (open: boolean) => void;
  t: Translate;
}

/** Enable (with password confirmation when the server asks) and revoke mouse control. */
export function useRemoteMouseAuthorization({
  busy,
  password,
  refreshSession,
  sessionId,
  setBusy,
  setError,
  setLastResult,
  setPassword,
  setPasswordOpen,
  t,
}: RemoteMouseAuthorizationOptions) {
  const requestMouseAuthorization = useCallback(async () => {
    if (!sessionId) return;
    await postSessionAuthorization(sessionId, "mouse-authorization");
    await refreshSession();
    setPasswordOpen(false);
    setPassword("");
  }, [refreshSession, sessionId, setPasswordOpen, setPassword]);

  const authorizeMouse = useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await requestMouseAuthorization();
    } catch (requestError) {
      reportEnableError(requestError, setPasswordOpen, setError, t);
    } finally {
      setBusy(false);
    }
  }, [busy, requestMouseAuthorization, sessionId, t, setBusy, setError, setPasswordOpen]);

  const confirmPasswordAndAuthorize = useCallback(async () => {
    if (!password || busy || !sessionId) return;
    setBusy(true);
    setError(null);
    try {
      await remoteControllerRequestJson("/api/auth/confirm-password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      await requestMouseAuthorization();
    } catch (requestError) {
      setError(requestError instanceof Error ? t(requestError.message) : t("Password confirmation failed."));
    } finally {
      setBusy(false);
    }
  }, [busy, password, requestMouseAuthorization, sessionId, t, setBusy, setError]);

  const stopMouse = useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await postSessionAuthorization(sessionId, "mouse-authorization/revoke");
      setLastResult(null);
      await refreshSession();
    } catch (requestError) {
      setError(requestError instanceof Error ? t(requestError.message) : t("Mouse command failed."));
    } finally {
      setBusy(false);
    }
  }, [busy, refreshSession, sessionId, t, setBusy, setError, setLastResult]);

  return { authorizeMouse, confirmPasswordAndAuthorize, stopMouse };
}

/**
 * A single explicit action enables both guarded capabilities. Each separate
 * permission, password, audit, tenant and exact-tab check stays on the server.
 */
export function useRemoteCombinedAuthorization({
  busy,
  controlEnabled,
  keyboardActive,
  password,
  refreshSession,
  sessionId,
  setBusy,
  setError,
  setPassword,
  setPasswordOpen,
  t,
}: Omit<RemoteMouseAuthorizationOptions, "setLastResult">) {
  const authorizeCombined = useCallback(async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await grantCombinedAuthorizations(sessionId, controlEnabled, keyboardActive, refreshSession);
      setPasswordOpen(false);
      setPassword("");
    } catch (requestError) {
      reportEnableError(requestError, setPasswordOpen, setError, t);
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    controlEnabled,
    keyboardActive,
    refreshSession,
    sessionId,
    t,
    setBusy,
    setError,
    setPassword,
    setPasswordOpen,
  ]);

  const confirmPasswordAndAuthorizeCombined = useCallback(async () => {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await remoteControllerRequestJson("/api/auth/confirm-password", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      // Authorization is deliberately a separate action after password confirmation.
      // Release busy first via the callback below rather than bypassing the server.
      setPasswordOpen(false);
      setPassword("");
      if (sessionId) await grantCombinedAuthorizations(sessionId, controlEnabled, keyboardActive, refreshSession);
    } catch (requestError) {
      setError(requestError instanceof Error ? t(requestError.message) : t("Password confirmation failed."));
    } finally {
      setBusy(false);
    }
  }, [
    busy,
    controlEnabled,
    keyboardActive,
    password,
    refreshSession,
    sessionId,
    t,
    setBusy,
    setError,
    setPassword,
    setPasswordOpen,
  ]);

  return { authorizeCombined, confirmPasswordAndAuthorizeCombined };
}
