import { KeyRound } from "lucide-react";
import { clearBiometricCredentials, saveBiometricCredentials } from "@/lib/biometricCredentials";
import { useLoginState } from "./LoginUseLoginState";
import { LoginSection } from "./LoginLoginSection";
import { LoginContent } from "./LoginContent";
import { voidAsync } from "@/lib/voidAsync";
import { LoginTwoFactorDialog } from "./LoginTwoFactorDialog";
import { LoginOptInPrompt } from "./LoginOptInPrompt";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { loginCatalog } from "@/i18n/catalog/login";

export { clearBiometricCredentials, saveBiometricCredentials };

export default function Login() {
  const { t, tNode } = useModuleTranslation(loginCatalog);
  const {
    BiometricIcon,
    biometricLabel,
    biometryPending,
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
  } = useLoginState();

  return (
    <div className="flex min-h-screen min-h-dvh flex-col xl:flex-row">
      {/* ══════════════════════════════════════════
          LEFT — Always-dark branding panel (desktop)
      ══════════════════════════════════════════ */}
      <LoginContent />

      {/* ══════════════════════════════════════════
          RIGHT — Premium themed panel
      ══════════════════════════════════════════ */}
      <LoginSection
        BiometricIcon={BiometricIcon}
        biometricLabel={biometricLabel}
        biometryPending={biometryPending}
        handleLogin={handleLogin}
        handlePasskeyLogin={handlePasskeyLogin}
        hasSavedPasskey={hasSavedPasskey}
        isDark={isDark}
        loginMutation={loginMutation}
        passKeyPending={passKeyPending}
        passkeySupported={passkeySupported}
        password={password}
        passwordInputRef={passwordInputRef}
        setPassword={setPassword}
        setShowPassword={setShowPassword}
        setUsername={setUsername}
        showBiometricButton={showBiometricButton}
        showPassword={showPassword}
        triggerBiometric={triggerBiometric}
        username={username}
      />

      <LoginTwoFactorDialog signIn={twoFactorStep} />
      {/* PASSKEY REGISTER PROMPT (web only) */}
      {showPasskeyRegister && (
        <LoginOptInPrompt
          icon={KeyRound}
          title={t("login.saveAPasskey")}
          description={t("login.signInInstantlyNext")}
          confirmLabel={passkeyRegPending ? t("login.settingUp") : t("login.savePasskey")}
          dismissLabel={t("login.notNow")}
          confirmTestId="button-save-passkey"
          dismissTestId="button-skip-passkey"
          pending={passkeyRegPending}
          onConfirm={voidAsync(handleRegisterPasskey)}
          onDismiss={handleSkipPasskey}
        />
      )}

      {/* BIOMETRIC OPT-IN PROMPT (native only) */}
      {showBioPrompt && (
        <LoginOptInPrompt
          icon={BiometricIcon}
          title={<>{tNode("login.enable", { biometricLabel })}</>}
          description={<>{tNode("login.signInInstantlyNext2", { biometricLabel })}</>}
          confirmLabel={<>{tNode("login.enable2", { biometricLabel })}</>}
          dismissLabel={t("login.notNow")}
          confirmTestId="button-enable-biometrics"
          dismissTestId="button-decline-biometrics"
          onConfirm={voidAsync(handleEnableBiometrics)}
          onDismiss={voidAsync(handleDeclineBiometrics)}
        />
      )}
    </div>
  );
}
