import type { BiometryType as NativeBiometry } from "@aparajita/capacitor-biometric-auth";
// Extracted from ./Login.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useEffect, useRef, useState } from "react";
import { Fingerprint, ScanFace } from "lucide-react";
import { apiRequest, resetCsrfToken } from "@/lib/queryClient";
import { loadBiometricCredentials, loadNativePreferences } from "@/lib/biometricCredentials";
import { markChristmasLoginEntrancePending } from "@/lib/christmasLoginEntrance";
import { OPT_IN_KEY, passkeySnoozeKey, passkeyStorageKey } from "./LoginIsPasskeySnoozed";
import { useLoginFormState } from "./useLoginFormState";

/** Whether the page is in its dark theme, followed while the sign-in page is open. */
function useIsDarkTheme() {
  const [isDark, setIsDark] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  );
  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => setIsDark(el.classList.contains("dark")));
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return isDark;
}

export function useLoginState() {
  const isDark = useIsDarkTheme();
  const loginFormState = useLoginFormState();
  const {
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
    isNative,
    passkeySupported,
    loginMutation,
    handleLogin,
    handleEnableBiometrics,
    handleDeclineBiometrics,
    twoFactorStep,
  } = loginFormState;

  const triggerBiometric = useCallback(
    async (creds?: { username: string; password: string }) => {
      setBiometryPending(true);
      try {
        const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
        await BiometricAuth.authenticate({
          reason: "Sign in to HMD ERP",
          cancelTitle: "Use Password",
          allowDeviceCredential: false,
        });
        const savedCreds = creds ?? (await loadBiometricCredentials());
        if (!savedCreds) {
          toast({
            title: "No saved credentials",
            description: "Please sign in with your password first.",
            variant: "destructive",
          });
          return;
        }
        loginMutation.mutate(savedCreds);
      } catch (err) {
        if (
          getErrorDetails(err).code !== "userCancel" &&
          getErrorDetails(err).code !== "systemCancel" &&
          getErrorDetails(err).code !== "appCancel"
        ) {
          toast({
            title: "Biometric failed",
            description: "Please sign in with your password.",
            variant: "destructive",
          });
        }
      } finally {
        setBiometryPending(false);
      }
    },
    [loginMutation, toast, setBiometryPending]
  );
  // useMutation returns a new object on every render, so triggerBiometric does
  // too. Reading it through a ref keeps the launch check below from re-running
  // on each render, which queued one device prompt and one sign-in per render.
  const triggerBiometricRef = useRef(triggerBiometric);
  useEffect(() => {
    triggerBiometricRef.current = triggerBiometric;
  }, [triggerBiometric]);

  useEffect(() => {
    if (!isNative) return;
    let cancelled = false;
    let launchPrompt: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        const [{ BiometricAuth, BiometryType }, Preferences] = await Promise.all([
          import("@aparajita/capacitor-biometric-auth"),
          loadNativePreferences(),
        ]);
        const info = await BiometricAuth.checkBiometry();
        if (cancelled || !info.isAvailable) return;
        const primaryType = info.biometryTypes?.[0];
        setBiometryAvailable(true);

        setBiometryLabel(primaryType, BiometryType, setBiometricLabel, setBiometricUsesFaceIcon);

        const creds = await loadBiometricCredentials();
        if (cancelled || !creds) return;
        setHasSavedCreds(true);
        const { value: optIn } = await Preferences.get({ key: OPT_IN_KEY });
        if (!cancelled && optIn === "yes") {
          launchPrompt = setTimeout(() => void triggerBiometricRef.current(creds), 600);
        }
      } catch {
        /* biometrics not available */
      }
    })();
    return () => {
      cancelled = true;
      if (launchPrompt) clearTimeout(launchPrompt);
    };
  }, [isNative, setBiometryAvailable, setBiometricLabel, setBiometricUsesFaceIcon, setHasSavedCreds]);
  const handleRegisterPasskey = async () => {
    setPasskeyRegPending(true);
    try {
      const optionsRes = await apiRequest("POST", "/api/auth/passkey/register/options", {});
      const options = await optionsRes.json();
      const { startRegistration } = await import("@simplewebauthn/browser");
      const regResponse = await startRegistration({ optionsJSON: options });
      const verifyRes = await apiRequest("POST", "/api/auth/passkey/register/verify", {
        ...regResponse,
        deviceName: navigator.platform || "Browser",
      });
      if (!verifyRes.ok) throw new Error("Passkey registration failed");
      localStorage.setItem(passkeyStorageKey(pendingPasskeyUser.current), "1");
      setHasSavedPasskey(true);
    } catch (err) {
      if (getErrorDetails(err).name === "NotAllowedError") {
        // user cancelled
      } else {
        toast({
          title: "Passkey setup failed",
          description: getErrorDetails(err).message || "Could not save passkey",
          variant: "destructive",
        });
      }
    } finally {
      setPasskeyRegPending(false);
      setShowPasskeyRegister(false);
      resetCsrfToken();
      pendingUserData.current = null;
      markChristmasLoginEntrancePending();
      window.location.href = "/";
    }
  };

  const handleSkipPasskey = () => {
    localStorage.setItem(passkeySnoozeKey(pendingPasskeyUser.current), String(Date.now()));
    setShowPasskeyRegister(false);
    resetCsrfToken();
    pendingUserData.current = null;
    markChristmasLoginEntrancePending();
    window.location.href = "/";
  };

  const handlePasskeyLogin = async () => {
    setPassKeyPending(true);
    try {
      const optionsRes = await apiRequest("POST", "/api/auth/passkey/authenticate/options", {
        username: username || undefined,
      });
      const options = await optionsRes.json();
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const assertion = await startAuthentication({ optionsJSON: options });
      // apiRequest rejects a refused verification with the server's message.
      await apiRequest("POST", "/api/auth/passkey/authenticate/verify", assertion);
      resetCsrfToken();
      markChristmasLoginEntrancePending();
      window.location.href = "/";
    } catch (err) {
      if (getErrorDetails(err).name === "NotAllowedError") return;
      toast({
        title: "Passkey failed",
        description: getErrorDetails(err).message || "Could not sign in with passkey",
        variant: "destructive",
      });
    } finally {
      setPassKeyPending(false);
    }
  };

  const showBiometricButton = isNative && biometryAvailable && hasSavedCreds;
  const BiometricIcon = biometricUsesFaceIcon ? ScanFace : Fingerprint;

  const cardStyle: React.CSSProperties = isDark
    ? {
        background: "rgba(13,13,13,0.92)",
        border: "1px solid rgba(212,175,55,0.22)",
        boxShadow: "0 0 0 1px rgba(212,175,55,0.06), 0 8px 60px rgba(0,0,0,0.6), 0 0 80px rgba(212,175,55,0.05)",
        backdropFilter: "blur(16px)",
      }
    : {
        background: "rgba(255,255,255,0.94)",
        border: "1px solid rgba(212,175,55,0.18)",
        boxShadow: "0 4px 6px rgba(0,0,0,0.04), 0 12px 40px rgba(0,0,0,0.08), 0 0 0 1px rgba(212,175,55,0.06)",
        backdropFilter: "blur(8px)",
      };
  return {
    BiometricIcon,
    biometricLabel,
    biometryPending,
    cardStyle,
    handleDeclineBiometrics,
    handleEnableBiometrics,
    handleLogin,
    handlePasskeyLogin,
    handleRegisterPasskey,
    handleSkipPasskey,
    hasSavedPasskey,
    isDark,
    loginMutation,
    passKeyPending,
    passkeyRegPending,
    passkeySupported,
    password,
    passwordInputRef,
    setPassword,
    setShowPassword,
    setUsername,
    showBioPrompt,
    showBiometricButton,
    showPasskeyRegister,
    showPassword,
    triggerBiometric,
    username,
    twoFactorStep,
  };
}

function setBiometryLabel(
  primaryType: NativeBiometry,
  BiometryType: typeof NativeBiometry,
  setBiometricLabel: React.Dispatch<React.SetStateAction<string>>,
  setBiometricUsesFaceIcon: React.Dispatch<React.SetStateAction<boolean>>
) {
  if (primaryType === BiometryType.faceId) {
    setBiometricLabel("Face ID");
    setBiometricUsesFaceIcon(true);
  } else if (primaryType === BiometryType.touchId) {
    setBiometricLabel("Touch ID");
  } else if (primaryType === BiometryType.faceAuthentication) {
    setBiometricLabel("Face Unlock");
    setBiometricUsesFaceIcon(true);
  } else if (primaryType === BiometryType.fingerprintAuthentication) {
    setBiometricLabel("Fingerprint");
  }
}
