// Extracted from ./LoginUseLoginState.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, resetCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { loadNativePreferences, saveBiometricCredentials } from "@/lib/biometricCredentials";
import { markChristmasLoginEntrancePending } from "@/lib/christmasLoginEntrance";
import { OPT_IN_KEY, PASSKEY_ENABLED, isPasskeySnoozed, passkeyStorageKey } from "./LoginIsPasskeySnoozed";
import { API } from "@/lib/api/endpoints";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateTwoFactorSignIn, type TwoFactorSignInTextKey } from "@/i18n/twoFactorSignInTranslations";
import type { TwoFactorSignedInUser } from "./LoginTwoFactorDialog";

type LoginCredentials = { username: string; password: string };
/** The password was right; the server now wants a second step (LoginTwoFactorDialog). */
export interface TwoFactorChallenge {
  enrollmentRequired: boolean;
  credentials: LoginCredentials;
}
function isTwoFactorChallengeResponse(
  data: unknown
): data is { twoFactorRequired: true; enrollmentRequired?: boolean } {
  return (
    typeof data === "object" && data !== null && (data as { twoFactorRequired?: unknown }).twoFactorRequired === true
  );
}

export function useLoginFormState() {
  const { toast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const [biometryAvailable, setBiometryAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState("Biometrics");
  const [biometricUsesFaceIcon, setBiometricUsesFaceIcon] = useState(false);
  const [hasSavedCreds, setHasSavedCreds] = useState(false);
  const [biometryPending, setBiometryPending] = useState(false);
  const [showBioPrompt, setShowBioPrompt] = useState(false);
  const pendingUserData = useRef<unknown>(null);
  const pendingCredentials = useRef<{ username: string; password: string } | null>(null);

  const [passKeyPending, setPassKeyPending] = useState(false);
  const [showPasskeyRegister, setShowPasskeyRegister] = useState(false);
  const [passkeyRegPending, setPasskeyRegPending] = useState(false);
  const [hasSavedPasskey, setHasSavedPasskey] = useState(false);
  const pendingPasskeyUser = useRef<string>("");
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<TwoFactorChallenge | null>(null);
  const language = useApplicationLanguageCode();

  const [isDark, setIsDark] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  );
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => setIsDark(el.classList.contains("dark")));
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    const capacitorBridge = (window as Window & { Capacitor?: unknown }).Capacitor;
    if (!capacitorBridge) return;

    let cancelled = false;
    void import("@capacitor/core").then(({ Capacitor }) => {
      if (!cancelled) setIsNative(Capacitor.isNativePlatform());
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isNative || !username) {
      setHasSavedPasskey(false);
      return;
    }
    setHasSavedPasskey(!!localStorage.getItem(passkeyStorageKey(username.trim())));
  }, [username, isNative]);

  const [, navigate] = useLocation();
  const passkeySupported =
    PASSKEY_ENABLED && !isNative && typeof window !== "undefined" && !!window.PublicKeyCredential;

  const finalizeLogin = () => {
    if (!pendingUserData.current) return;
    queryClient.setQueryData([API.auth.me.path], pendingUserData.current);
    resetCsrfToken();
    pendingUserData.current = null;
    pendingCredentials.current = null;
    markChristmasLoginEntrancePending();
    navigate("/");
  };

  const loginMutation = useMutation({
    mutationFn: async (credentials: { username: string; password: string }) => {
      const res = await apiRequest("POST", "/api/auth/login", credentials);
      return await res.json();
    },
    onSuccess: async (userData, credentials) => {
      if (isTwoFactorChallengeResponse(userData)) {
        setTwoFactorChallenge({ enrollmentRequired: Boolean(userData.enrollmentRequired), credentials });
        return;
      }
      await continueAfterSignIn(userData, credentials);
    },
    onError: (error: ClientErrorLike) => {
      setPassword("");
      requestAnimationFrame(() => passwordInputRef.current?.focus());
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: "Login Failed",
        description: error.message || "Invalid username or password",
        variant: "destructive",
      });
    },
  });

  /** The steps after a completed sign-in: biometric or passkey offers, then the app. */
  async function continueAfterSignIn(userData: unknown, credentials: LoginCredentials) {
    if (isNative && biometryAvailable) {
      const Preferences = await loadNativePreferences();
      const { value: optIn } = await Preferences.get({ key: OPT_IN_KEY });
      if (optIn === "yes") {
        await saveBiometricCredentials(credentials.username, credentials.password);
        setHasSavedCreds(true);
        queryClient.setQueryData([API.auth.me.path], userData);
        resetCsrfToken();
        markChristmasLoginEntrancePending();
        navigate("/");
      } else if (optIn === "no") {
        queryClient.setQueryData([API.auth.me.path], userData);
        resetCsrfToken();
        markChristmasLoginEntrancePending();
        navigate("/");
      } else {
        pendingUserData.current = userData;
        pendingCredentials.current = credentials;
        setShowBioPrompt(true);
      }
    } else if (!isNative && passkeySupported) {
      const alreadySaved = !!localStorage.getItem(passkeyStorageKey(credentials.username));
      const snoozed = isPasskeySnoozed(credentials.username);
      if (alreadySaved || snoozed) {
        resetCsrfToken();
        markChristmasLoginEntrancePending();
        window.location.href = "/";
      } else {
        pendingUserData.current = userData;
        pendingPasskeyUser.current = credentials.username;
        setShowPasskeyRegister(true);
      }
    } else {
      resetCsrfToken();
      markChristmasLoginEntrancePending();
      window.location.href = "/";
    }
  }

  const handleTwoFactorSignedIn = (user: TwoFactorSignedInUser) => {
    const challenge = twoFactorChallenge;
    setTwoFactorChallenge(null);
    if (!challenge) return;
    if (typeof user.recoveryCodesRemaining === "number") {
      toast({ description: translateTwoFactorSignIn("recoveryUsed", language) });
    }
    void continueAfterSignIn(user, challenge.credentials);
  };

  const handleTwoFactorRestart = (messageKey: TwoFactorSignInTextKey | null) => {
    setTwoFactorChallenge(null);
    setPassword("");
    requestAnimationFrame(() => passwordInputRef.current?.focus());
    if (messageKey) {
      toast({ description: translateTwoFactorSignIn(messageKey, language), variant: "destructive" });
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMutation.isPending || biometryPending) return;
    if (!username || !password) {
      toast({
        title: "Missing information",
        description: "Please enter both username and password",
        variant: "destructive",
      });
      return;
    }
    loginMutation.mutate({ username, password });
  };

  const handleEnableBiometrics = async () => {
    setShowBioPrompt(false);
    if (pendingCredentials.current) {
      await saveBiometricCredentials(pendingCredentials.current.username, pendingCredentials.current.password);
      setHasSavedCreds(true);
    }
    const Preferences = await loadNativePreferences();
    await Preferences.set({ key: OPT_IN_KEY, value: "yes" });
    finalizeLogin();
  };

  const handleDeclineBiometrics = async () => {
    setShowBioPrompt(false);
    const Preferences = await loadNativePreferences();
    await Preferences.set({ key: OPT_IN_KEY, value: "no" });
    finalizeLogin();
  };
  return {
    toast,
    username,
    setUsername,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    passwordInputRef,
    biometryAvailable,
    setBiometryAvailable,
    biometricLabel,
    setBiometricLabel,
    biometricUsesFaceIcon,
    setBiometricUsesFaceIcon,
    hasSavedCreds,
    setHasSavedCreds,
    biometryPending,
    setBiometryPending,
    showBioPrompt,
    pendingUserData,
    passKeyPending,
    setPassKeyPending,
    showPasskeyRegister,
    setShowPasskeyRegister,
    passkeyRegPending,
    setPasskeyRegPending,
    hasSavedPasskey,
    setHasSavedPasskey,
    pendingPasskeyUser,
    isDark,
    isNative,
    passkeySupported,
    loginMutation,
    handleLogin,
    handleEnableBiometrics,
    handleDeclineBiometrics,
    twoFactorChallenge,
    handleTwoFactorSignedIn,
    handleTwoFactorRestart,
  };
}
