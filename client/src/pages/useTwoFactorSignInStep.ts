import { useState, type RefObject } from "react";
import type { useToast } from "@/hooks/use-toast";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateTwoFactorSignIn, type TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";
import type { TwoFactorSignInStep, TwoFactorSignedInUser } from "./LoginTwoFactorDialog";

export type LoginCredentials = { username: string; password: string };

function isTwoFactorChallengeResponse(
  data: unknown
): data is { twoFactorRequired: true; enrollmentRequired?: boolean } {
  return (
    typeof data === "object" && data !== null && (data as { twoFactorRequired?: unknown }).twoFactorRequired === true
  );
}

/**
 * The second sign-in step for accounts that must use two-step verification.
 * offer() takes the password sign-in response and returns true when the
 * server asked for a code (LoginTwoFactorDialog then shows); once the code is
 * accepted, sign-in carries on through continueAfterSignIn.
 */
export function useTwoFactorSignInStep(options: {
  toast: ReturnType<typeof useToast>["toast"];
  setPassword: (value: string) => void;
  passwordInputRef: RefObject<HTMLInputElement | null>;
  continueAfterSignIn: (user: unknown, credentials: LoginCredentials) => Promise<void>;
}) {
  const { toast, setPassword, passwordInputRef, continueAfterSignIn } = options;
  const language = useApplicationLanguageCode();
  const [challenge, setChallenge] = useState<{ enrollmentRequired: boolean; credentials: LoginCredentials } | null>(
    null
  );

  const offer = (response: unknown, credentials: LoginCredentials) => {
    if (!isTwoFactorChallengeResponse(response)) return false;
    setChallenge({ enrollmentRequired: Boolean(response.enrollmentRequired), credentials });
    return true;
  };

  const onSignedIn = (user: TwoFactorSignedInUser) => {
    setChallenge(null);
    if (!challenge) return;
    if (typeof user.recoveryCodesRemaining === "number") {
      toast({ description: translateTwoFactorSignIn("recoveryUsed", language) });
    }
    void continueAfterSignIn(user, challenge.credentials);
  };

  const onRestart = (messageKey: TwoFactorSignInTextKey | null) => {
    setChallenge(null);
    setPassword("");
    requestAnimationFrame(() => passwordInputRef.current?.focus());
    if (messageKey) toast({ description: translateTwoFactorSignIn(messageKey, language), variant: "destructive" });
  };

  const step: TwoFactorSignInStep = { challenge, onSignedIn, onRestart };
  return { offer, step };
}
