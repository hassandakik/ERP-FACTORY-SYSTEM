import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import type { TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";

/** The signed-in user the server returns once the second step is accepted. */
export type TwoFactorSignedInUser = Record<string, unknown> & {
  recoveryCodes?: string[];
  recoveryCodesRemaining?: number;
};

export interface EnrollmentDetails {
  secret: string;
  otpauthUri: string;
}

export type TwoFactorStep = "preparing" | "enroll" | "verify" | "recoveryCodes";

export interface TwoFactorDialogCallbacks {
  onSignedIn: (user: TwoFactorSignedInUser) => void;
  onRestart: (messageKey: TwoFactorSignInTextKey | null) => void;
}

/** Maps a refusal from /api/auth/2fa/* to the message shown, and whether the sign-in must restart. */
export function describeRefusal(error: unknown): { key: TwoFactorSignInTextKey; restart: boolean } {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "TWO_FACTOR_SIGN_IN_EXPIRED") return { key: "expired", restart: true };
  if (code === "TWO_FACTOR_LOCKED") return { key: "locked", restart: true };
  if (code === "TWO_FACTOR_CODE_INVALID") return { key: "wrongCode", restart: false };
  return { key: "failed", restart: false };
}

/** Sends the typed code: confirms the new app while enrolling, otherwise verifies a code or recovery code. */
async function sendCode(step: TwoFactorStep, useRecoveryCode: boolean, code: string) {
  if (step === "enroll") {
    const res = await apiRequest("POST", API.auth.twoFactorEnrollConfirm.path, { code: code.replace(/\s/g, "") });
    return (await res.json()) as TwoFactorSignedInUser;
  }
  const body = useRecoveryCode ? { recoveryCode: code.trim() } : { code: code.replace(/\s/g, "") };
  return (await (await apiRequest("POST", API.auth.twoFactorVerify.path, body)).json()) as TwoFactorSignedInUser;
}

/** Renders an otpauth:// link as a QR code image (GIF data URL); empty while loading. */
export function useQrImage(text: string | null): string {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    void import("qrcode-generator").then(({ default: qrcode }) => {
      const qr = qrcode(0, "M");
      qr.addData(text);
      qr.make();
      if (!cancelled) setSrc(qr.createDataURL(5, 2));
    });
    return () => {
      cancelled = true;
    };
  }, [text]);
  return src;
}

/** Asks the server for a new authenticator secret when the account has none yet. */
function useEnrollmentStart(
  enrollmentRequired: boolean,
  onRestart: TwoFactorDialogCallbacks["onRestart"],
  onReady: (details: EnrollmentDetails) => void
) {
  useEffect(() => {
    if (!enrollmentRequired) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiRequest("POST", API.auth.twoFactorEnrollStart.path, {});
        const details = (await res.json()) as EnrollmentDetails;
        if (!cancelled) onReady(details);
      } catch (error) {
        const refusal = describeRefusal(error);
        if (!cancelled) onRestart(refusal.restart ? refusal.key : "failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enrollmentRequired, onRestart, onReady]);
}

/** State and actions behind LoginTwoFactorDialog. */
export function useTwoFactorDialog(enrollmentRequired: boolean, { onSignedIn, onRestart }: TwoFactorDialogCallbacks) {
  const [step, setStep] = useState<TwoFactorStep>(enrollmentRequired ? "preparing" : "verify");
  const [enrollment, setEnrollment] = useState<EnrollmentDetails | null>(null);
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<TwoFactorSignInTextKey | null>(null);
  const [signedIn, setSignedIn] = useState<TwoFactorSignedInUser | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onReady = useCallback((details: EnrollmentDetails) => {
    setEnrollment(details);
    setStep("enroll");
  }, []);
  useEnrollmentStart(enrollmentRequired, onRestart, onReady);

  useEffect(() => {
    if (step === "enroll" || step === "verify") inputRef.current?.focus();
  }, [step, useRecoveryCode]);

  const submit = async () => {
    if (!code.trim() || pending) return;
    setPending(true);
    setMessage(null);
    try {
      const user = await sendCode(step, useRecoveryCode, code);
      if (step === "enroll" && user.recoveryCodes?.length) {
        setSignedIn(user);
        setStep("recoveryCodes");
      } else {
        onSignedIn(user);
      }
    } catch (error) {
      const refusal = describeRefusal(error);
      if (refusal.restart) return onRestart(refusal.key);
      setMessage(refusal.key);
      setCode("");
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  };

  const toggleRecoveryCode = () => {
    setUseRecoveryCode((value) => !value);
    setCode("");
    setMessage(null);
  };

  return {
    step,
    enrollment,
    code,
    setCode,
    useRecoveryCode,
    toggleRecoveryCode,
    pending,
    message,
    signedIn,
    inputRef,
    submit,
  };
}
