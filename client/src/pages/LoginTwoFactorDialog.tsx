import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateTwoFactorSignIn, type TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";
import { voidAsync } from "@/lib/voidAsync";
import { BTN_BG, BTN_SHADOW, GOLD_LIGHT } from "./LoginIsPasskeySnoozed";

/** The signed-in user the server returns once the second step is accepted. */
export type TwoFactorSignedInUser = Record<string, unknown> & {
  recoveryCodes?: string[];
  recoveryCodesRemaining?: number;
};

interface EnrollmentDetails {
  secret: string;
  otpauthUri: string;
}

type Step = "preparing" | "enroll" | "verify" | "recoveryCodes";

/** Maps a refusal from /api/auth/2fa/* to the message shown, and whether the sign-in must restart. */
function describeRefusal(error: unknown): { key: TwoFactorSignInTextKey; restart: boolean } {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "TWO_FACTOR_SIGN_IN_EXPIRED") return { key: "expired", restart: true };
  if (code === "TWO_FACTOR_LOCKED") return { key: "locked", restart: true };
  if (code === "TWO_FACTOR_CODE_INVALID") return { key: "wrongCode", restart: false };
  return { key: "failed", restart: false };
}

/** Renders an otpauth:// link as a QR code image (GIF data URL); empty while loading. */
function useQrImage(text: string | null): string {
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

/**
 * The second step of a password sign-in for accounts that must use two-step
 * verification: sets up an authenticator app when the account has none (then
 * shows the one-time recovery codes), or asks for the current code or a
 * recovery code. Calls onSignedIn with the user once the server issues the
 * session, or onRestart when the sign-in must begin again from the password.
 */
export function LoginTwoFactorDialog({
  enrollmentRequired,
  onSignedIn,
  onRestart,
}: {
  enrollmentRequired: boolean;
  onSignedIn: (user: TwoFactorSignedInUser) => void;
  onRestart: (messageKey: TwoFactorSignInTextKey | null) => void;
}) {
  const language = useApplicationLanguageCode();
  const t = (key: TwoFactorSignInTextKey) => translateTwoFactorSignIn(key, language);
  const [step, setStep] = useState<Step>(enrollmentRequired ? "preparing" : "verify");
  const [enrollment, setEnrollment] = useState<EnrollmentDetails | null>(null);
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<TwoFactorSignInTextKey | null>(null);
  const [signedIn, setSignedIn] = useState<TwoFactorSignedInUser | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const qrImage = useQrImage(enrollment?.otpauthUri ?? null);

  useEffect(() => {
    if (!enrollmentRequired) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiRequest("POST", API.auth.twoFactorEnrollStart.path, {});
        const details = (await res.json()) as EnrollmentDetails;
        if (cancelled) return;
        setEnrollment(details);
        setStep("enroll");
      } catch (error) {
        if (!cancelled) onRestart(describeRefusal(error).restart ? describeRefusal(error).key : "failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enrollmentRequired, onRestart]);

  useEffect(() => {
    if (step === "enroll" || step === "verify") inputRef.current?.focus();
  }, [step, useRecoveryCode]);

  const submit = async () => {
    if (!code.trim() || pending) return;
    setPending(true);
    setMessage(null);
    try {
      const enrolling = step === "enroll";
      const url = enrolling ? API.auth.twoFactorEnrollConfirm.path : API.auth.twoFactorVerify.path;
      const body = !enrolling && useRecoveryCode ? { recoveryCode: code.trim() } : { code: code.replace(/\s/g, "") };
      const user = (await (await apiRequest("POST", url, body)).json()) as TwoFactorSignedInUser;
      if (enrolling && user.recoveryCodes?.length) {
        setSignedIn(user);
        setStep("recoveryCodes");
      } else {
        onSignedIn(user);
      }
    } catch (error) {
      const refusal = describeRefusal(error);
      if (refusal.restart) {
        onRestart(refusal.key);
        return;
      }
      setMessage(refusal.key);
      setCode("");
      inputRef.current?.focus();
    } finally {
      setPending(false);
    }
  };

  const copyRecoveryCodes = async () => {
    if (!signedIn?.recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(signedIn.recoveryCodes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const heading = step === "recoveryCodes" ? t("recoveryTitle") : step === "verify" ? t("title") : t("enrollTitle");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-4 pb-6 sm:pb-0"
      style={{ background: "rgba(0,0,0,0.70)", backdropFilter: "blur(8px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="two-factor-heading"
      data-testid="dialog-two-factor"
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 space-y-5 max-h-[92dvh] overflow-y-auto"
        style={{
          background: "rgba(12,12,18,0.97)",
          border: "1px solid rgba(212,175,55,0.26)",
          boxShadow: "0 0 0 1px rgba(212,175,55,0.06), 0 24px 64px rgba(0,0,0,0.75)",
        }}
      >
        <div className="flex flex-col items-center text-center gap-3 pt-1">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-full"
            style={{ background: "rgba(212,175,55,0.12)", border: "1px solid rgba(212,175,55,0.28)" }}
          >
            <ShieldCheck className="h-7 w-7" style={{ color: GOLD_LIGHT }} />
          </div>
          <p id="two-factor-heading" className="font-bold text-base" style={{ color: "#f0e6c8" }}>
            {heading}
          </p>
        </div>

        {step === "preparing" && (
          <p className="text-center text-sm" style={{ color: "rgba(240,230,200,0.7)" }}>
            {t("preparing")}
          </p>
        )}

        {step === "enroll" && enrollment && (
          <div className="space-y-3 text-center">
            <p className="text-xs" style={{ color: "rgba(240,230,200,0.75)" }}>
              {t("enrollIntro")}
            </p>
            {qrImage && (
              <img
                src={qrImage}
                alt={t("enrollTitle")}
                className="mx-auto h-44 w-44 rounded-lg bg-white p-1"
                data-testid="img-two-factor-qr"
              />
            )}
            <p className="text-xs" style={{ color: "rgba(240,230,200,0.6)" }}>
              {t("manualKey")}
            </p>
            <p
              className="font-mono text-sm tracking-wider break-all select-all"
              dir="ltr"
              style={{ color: "#f0e6c8" }}
              data-testid="text-two-factor-secret"
            >
              {enrollment.secret.replace(/(.{4})/g, "$1 ").trim()}
            </p>
            <a
              href={enrollment.otpauthUri}
              className="inline-block text-xs underline"
              style={{ color: GOLD_LIGHT }}
              data-testid="link-two-factor-open-app"
            >
              {t("openInApp")}
            </a>
          </div>
        )}

        {step === "verify" && (
          <p className="text-center text-xs" style={{ color: "rgba(240,230,200,0.75)" }}>
            {useRecoveryCode ? t("recoveryLabel") : t("verifyIntro")}
          </p>
        )}

        {(step === "enroll" || step === "verify") && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <input
              ref={inputRef}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode={useRecoveryCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              aria-label={useRecoveryCode ? t("recoveryLabel") : t("codeLabel")}
              placeholder={useRecoveryCode ? "XXXX-XXXX-XXXX" : "123 456"}
              maxLength={useRecoveryCode ? 20 : 7}
              dir="ltr"
              className="w-full h-12 rounded-xl text-center font-mono text-lg tracking-widest"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(212,175,55,0.30)",
                color: "#f0e6c8",
              }}
              data-testid="input-two-factor-code"
            />
            {message && (
              <p role="alert" className="text-center text-xs" style={{ color: "#f87171" }}>
                {t(message)}
              </p>
            )}
            <button
              type="submit"
              disabled={pending || !code.trim()}
              className="w-full h-11 rounded-xl font-bold text-sm text-black disabled:opacity-60"
              style={{ background: BTN_BG, boxShadow: BTN_SHADOW }}
              data-testid="button-two-factor-submit"
            >
              {pending ? t("submitting") : t("submit")}
            </button>
            {step === "verify" && (
              <button
                type="button"
                onClick={() => {
                  setUseRecoveryCode((value) => !value);
                  setCode("");
                  setMessage(null);
                }}
                className="w-full text-xs underline"
                style={{ color: "rgba(212,175,55,0.7)" }}
                data-testid="button-two-factor-toggle-recovery"
              >
                {useRecoveryCode ? t("useApp") : t("useRecovery")}
              </button>
            )}
            <button
              type="button"
              onClick={() => onRestart(null)}
              className="w-full h-10 rounded-xl font-semibold text-xs"
              style={{ color: "rgba(212,175,55,0.48)", background: "transparent" }}
              data-testid="button-two-factor-cancel"
            >
              {t("cancel")}
            </button>
          </form>
        )}

        {step === "recoveryCodes" && signedIn?.recoveryCodes && (
          <div className="space-y-3">
            <p className="text-center text-xs" style={{ color: "rgba(240,230,200,0.75)" }}>
              {t("recoveryIntro")}
            </p>
            <ul
              className="grid grid-cols-2 gap-2 rounded-xl p-3 font-mono text-sm"
              dir="ltr"
              style={{ background: "rgba(255,255,255,0.06)", color: "#f0e6c8" }}
              data-testid="list-two-factor-recovery-codes"
            >
              {signedIn.recoveryCodes.map((recoveryCode) => (
                <li key={recoveryCode} className="text-center">
                  {recoveryCode}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={voidAsync(copyRecoveryCodes)}
              className="w-full h-10 rounded-xl font-semibold text-xs"
              style={{ color: GOLD_LIGHT, border: "1px solid rgba(212,175,55,0.30)" }}
              data-testid="button-two-factor-copy-codes"
            >
              {copied ? t("copied") : t("copy")}
            </button>
            <button
              type="button"
              onClick={() => onSignedIn(signedIn)}
              className="w-full h-11 rounded-xl font-bold text-sm text-black"
              style={{ background: BTN_BG, boxShadow: BTN_SHADOW }}
              data-testid="button-two-factor-continue"
            >
              {t("continueAfterSaving")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
