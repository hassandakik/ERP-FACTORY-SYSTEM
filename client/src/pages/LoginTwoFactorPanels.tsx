import { useState, type ReactNode, type RefObject } from "react";
import { ShieldCheck } from "lucide-react";
import type { TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";
import { voidAsync } from "@/lib/voidAsync";
import { BTN_BG, BTN_SHADOW, GOLD_LIGHT } from "./LoginIsPasskeySnoozed";
import { useQrImage, type EnrollmentDetails } from "./LoginTwoFactorDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { loginCatalog } from "@/i18n/catalog/login";

type Translate = (key: TwoFactorSignInTextKey) => string;
const MUTED = "rgba(240,230,200,0.75)";
const CREAM = "#f0e6c8";

/** The dimmed overlay, card, shield icon and heading around every step. */
export function TwoFactorFrame({ heading, children }: { heading: string; children: ReactNode }) {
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
          <p id="two-factor-heading" className="font-bold text-base" style={{ color: CREAM }}>
            {heading}
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}

/** QR code, the key as text and an open-in-app link for adding the account to an authenticator. */
export function EnrollmentDetailsPanel({ enrollment, t }: { enrollment: EnrollmentDetails; t: Translate }) {
  const qrImage = useQrImage(enrollment.otpauthUri);
  return (
    <div className="space-y-3 text-center">
      <p className="text-xs" style={{ color: MUTED }}>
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
        style={{ color: CREAM }}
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
  );
}

export interface CodeEntryProps {
  t: Translate;
  code: string;
  setCode: (value: string) => void;
  useRecoveryCode: boolean;
  canUseRecoveryCode: boolean;
  toggleRecoveryCode: () => void;
  pending: boolean;
  message: TwoFactorSignInTextKey | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onSubmit: () => void;
  onCancel: () => void;
}

/** The code field with submit, recovery-code toggle and cancel. */
export function CodeEntryForm(props: CodeEntryProps) {
  const { t: mt } = useModuleTranslation(loginCatalog);
  const { t, code, useRecoveryCode, pending } = props;
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <input
        ref={props.inputRef}
        value={code}
        onChange={(event) => props.setCode(event.target.value)}
        inputMode={useRecoveryCode ? "text" : "numeric"}
        autoComplete="one-time-code"
        aria-label={useRecoveryCode ? t("recoveryLabel") : t("codeLabel")}
        placeholder={useRecoveryCode ? mt("login.xxxxXxxxXxxx") : "123 456"}
        maxLength={useRecoveryCode ? 20 : 7}
        dir="ltr"
        className="w-full h-12 rounded-xl text-center font-mono text-lg tracking-widest"
        style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(212,175,55,0.30)", color: CREAM }}
        data-testid="input-two-factor-code"
      />
      {props.message && (
        <p role="alert" className="text-center text-xs" style={{ color: "#f87171" }}>
          {t(props.message)}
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
      {props.canUseRecoveryCode && (
        <button
          type="button"
          onClick={props.toggleRecoveryCode}
          className="w-full text-xs underline"
          style={{ color: "rgba(212,175,55,0.7)" }}
          data-testid="button-two-factor-toggle-recovery"
        >
          {useRecoveryCode ? t("useApp") : t("useRecovery")}
        </button>
      )}
      <button
        type="button"
        onClick={props.onCancel}
        className="w-full h-10 rounded-xl font-semibold text-xs"
        style={{ color: "rgba(212,175,55,0.48)", background: "transparent" }}
        data-testid="button-two-factor-cancel"
      >
        {t("cancel")}
      </button>
    </form>
  );
}

/** The one-time recovery codes after enrolment, with copy and continue. */
export function RecoveryCodesPanel({
  codes,
  t,
  onContinue,
}: {
  codes: string[];
  t: Translate;
  onContinue: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-center text-xs" style={{ color: MUTED }}>
        {t("recoveryIntro")}
      </p>
      <ul
        className="grid grid-cols-2 gap-2 rounded-xl p-3 font-mono text-sm"
        dir="ltr"
        style={{ background: "rgba(255,255,255,0.06)", color: CREAM }}
        data-testid="list-two-factor-recovery-codes"
      >
        {codes.map((recoveryCode) => (
          <li key={recoveryCode} className="text-center">
            {recoveryCode}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={voidAsync(copy)}
        className="w-full h-10 rounded-xl font-semibold text-xs"
        style={{ color: GOLD_LIGHT, border: "1px solid rgba(212,175,55,0.30)" }}
        data-testid="button-two-factor-copy-codes"
      >
        {copied ? t("copied") : t("copy")}
      </button>
      <button
        type="button"
        onClick={onContinue}
        className="w-full h-11 rounded-xl font-bold text-sm text-black"
        style={{ background: BTN_BG, boxShadow: BTN_SHADOW }}
        data-testid="button-two-factor-continue"
      >
        {t("continueAfterSaving")}
      </button>
    </div>
  );
}
