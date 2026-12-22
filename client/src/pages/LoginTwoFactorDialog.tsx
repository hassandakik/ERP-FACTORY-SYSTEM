import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateTwoFactorSignIn, type TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";
import { useTwoFactorDialog, type TwoFactorDialogCallbacks, type TwoFactorStep } from "./LoginTwoFactorDialogState";
import { CodeEntryForm, EnrollmentDetailsPanel, RecoveryCodesPanel, TwoFactorFrame } from "./LoginTwoFactorPanels";

export type { TwoFactorSignedInUser } from "./LoginTwoFactorDialogState";

/** The password was right and the server wants the second step; null while no sign-in waits on it. */
export interface TwoFactorSignInStep extends TwoFactorDialogCallbacks {
  challenge: { enrollmentRequired: boolean } | null;
}

/**
 * The second step of a password sign-in for accounts that must use two-step
 * verification: sets up an authenticator app when the account has none (then
 * shows the one-time recovery codes), or asks for the current code or a
 * recovery code. Calls onSignedIn with the user once the server issues the
 * session, or onRestart when the sign-in must begin again from the password.
 */
export function LoginTwoFactorDialog({ signIn }: { signIn: TwoFactorSignInStep }) {
  if (!signIn.challenge) return null;
  return <TwoFactorDialogSteps enrollmentRequired={signIn.challenge.enrollmentRequired} callbacks={signIn} />;
}

const HEADING: Record<TwoFactorStep, TwoFactorSignInTextKey> = {
  preparing: "enrollTitle",
  enroll: "enrollTitle",
  verify: "title",
  recoveryCodes: "recoveryTitle",
};
/** The line under the heading; the enrolment and recovery-code panels carry their own. */
const INTRO: Record<TwoFactorStep, TwoFactorSignInTextKey | null> = {
  preparing: "preparing",
  enroll: null,
  verify: "verifyIntro",
  recoveryCodes: null,
};

function TwoFactorDialogSteps({
  enrollmentRequired,
  callbacks,
}: {
  enrollmentRequired: boolean;
  callbacks: TwoFactorDialogCallbacks;
}) {
  const language = useApplicationLanguageCode();
  const t = (key: TwoFactorSignInTextKey) => translateTwoFactorSignIn(key, language);
  const dialog = useTwoFactorDialog(enrollmentRequired, callbacks);
  const { step, signedIn } = dialog;

  return (
    <TwoFactorFrame heading={t(HEADING[step])}>
      {INTRO[step] && (
        <p className="text-center text-xs" style={{ color: "rgba(240,230,200,0.75)" }}>
          {t(step === "verify" && dialog.useRecoveryCode ? "recoveryLabel" : INTRO[step])}
        </p>
      )}
      {step === "enroll" && dialog.enrollment && <EnrollmentDetailsPanel enrollment={dialog.enrollment} t={t} />}
      {(step === "enroll" || step === "verify") && (
        <CodeEntryForm
          t={t}
          code={dialog.code}
          setCode={dialog.setCode}
          useRecoveryCode={dialog.useRecoveryCode}
          canUseRecoveryCode={step === "verify"}
          toggleRecoveryCode={dialog.toggleRecoveryCode}
          pending={dialog.pending}
          message={dialog.message}
          inputRef={dialog.inputRef}
          onSubmit={() => void dialog.submit()}
          onCancel={() => callbacks.onRestart(null)}
        />
      )}
      {step === "recoveryCodes" && signedIn?.recoveryCodes && (
        <RecoveryCodesPanel codes={signedIn.recoveryCodes} t={t} onContinue={() => callbacks.onSignedIn(signedIn)} />
      )}
    </TwoFactorFrame>
  );
}
