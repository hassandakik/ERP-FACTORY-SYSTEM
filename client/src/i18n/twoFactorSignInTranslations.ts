import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

/** Text for the two-step verification dialog shown after a correct password. */
const twoFactorSignInText = {
  title: {
    en: "Two-step verification",
    ar: "التحقق بخطوتين",
    fr: "Vérification en deux étapes",
  },
  enrollTitle: {
    en: "Set up your authenticator app",
    ar: "إعداد تطبيق المصادقة",
    fr: "Configurez votre application d’authentification",
  },
  enrollIntro: {
    en: "Your account needs a second step to sign in. Scan this code with an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code it shows.",
    ar: "يتطلب حسابك خطوة ثانية لتسجيل الدخول. امسح هذا الرمز باستخدام تطبيق مصادقة مثل Google Authenticator أو Microsoft Authenticator أو 1Password، ثم أدخل الرمز المكوّن من 6 أرقام الذي يظهر فيه.",
    fr: "Votre compte exige une deuxième étape pour se connecter. Scannez ce code avec une application d’authentification comme Google Authenticator, Microsoft Authenticator ou 1Password, puis saisissez le code à 6 chiffres affiché.",
  },
  manualKey: {
    en: "Or enter this key in the app:",
    ar: "أو أدخل هذا المفتاح في التطبيق:",
    fr: "Ou saisissez cette clé dans l’application :",
  },
  openInApp: {
    en: "Open in authenticator app",
    ar: "فتح في تطبيق المصادقة",
    fr: "Ouvrir dans l’application d’authentification",
  },
  verifyIntro: {
    en: "Enter the 6-digit code from your authenticator app.",
    ar: "أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.",
    fr: "Saisissez le code à 6 chiffres de votre application d’authentification.",
  },
  codeLabel: {
    en: "6-digit code",
    ar: "رمز من 6 أرقام",
    fr: "Code à 6 chiffres",
  },
  recoveryLabel: {
    en: "Recovery code",
    ar: "رمز الاسترداد",
    fr: "Code de récupération",
  },
  useRecovery: {
    en: "Use a recovery code instead",
    ar: "استخدام رمز استرداد بدلاً من ذلك",
    fr: "Utiliser un code de récupération",
  },
  useApp: {
    en: "Use the code from my app instead",
    ar: "استخدام الرمز من التطبيق بدلاً من ذلك",
    fr: "Utiliser le code de mon application",
  },
  submit: {
    en: "Verify",
    ar: "تحقق",
    fr: "Vérifier",
  },
  submitting: {
    en: "Checking…",
    ar: "جارٍ التحقق…",
    fr: "Vérification…",
  },
  preparing: {
    en: "Preparing…",
    ar: "جارٍ التحضير…",
    fr: "Préparation…",
  },
  cancel: {
    en: "Cancel",
    ar: "إلغاء",
    fr: "Annuler",
  },
  recoveryTitle: {
    en: "Save your recovery codes",
    ar: "احفظ رموز الاسترداد",
    fr: "Enregistrez vos codes de récupération",
  },
  recoveryIntro: {
    en: "If you lose your phone, each code signs you in once. Keep them somewhere safe. They will not be shown again.",
    ar: "إذا فقدت هاتفك، يتيح لك كل رمز تسجيل الدخول مرة واحدة. احفظها في مكان آمن، فلن تُعرض مرة أخرى.",
    fr: "Si vous perdez votre téléphone, chaque code vous connecte une fois. Conservez-les en lieu sûr : ils ne seront plus affichés.",
  },
  copy: {
    en: "Copy codes",
    ar: "نسخ الرموز",
    fr: "Copier les codes",
  },
  copied: {
    en: "Copied",
    ar: "تم النسخ",
    fr: "Copié",
  },
  continueAfterSaving: {
    en: "I have saved them, continue",
    ar: "لقد حفظتها، متابعة",
    fr: "Je les ai enregistrés, continuer",
  },
  wrongCode: {
    en: "That code is not correct. Try again.",
    ar: "هذا الرمز غير صحيح. حاول مرة أخرى.",
    fr: "Ce code est incorrect. Réessayez.",
  },
  expired: {
    en: "Your sign-in expired. Please enter your password again.",
    ar: "انتهت صلاحية تسجيل الدخول. يرجى إدخال كلمة المرور مرة أخرى.",
    fr: "Votre connexion a expiré. Saisissez à nouveau votre mot de passe.",
  },
  locked: {
    en: "Too many wrong codes. Please try again later.",
    ar: "عدد كبير من الرموز الخاطئة. يرجى المحاولة لاحقاً.",
    fr: "Trop de codes incorrects. Réessayez plus tard.",
  },
  failed: {
    en: "Verification failed",
    ar: "فشل التحقق",
    fr: "Échec de la vérification",
  },
  recoveryUsed: {
    en: "Recovery code used. Set up a new authenticator soon if you have lost your phone.",
    ar: "تم استخدام رمز استرداد. أعد إعداد تطبيق المصادقة قريباً إذا فقدت هاتفك.",
    fr: "Code de récupération utilisé. Configurez bientôt une nouvelle application si vous avez perdu votre téléphone.",
  },
} as const satisfies Record<string, Record<ApplicationLanguage, string>>;

export type TwoFactorSignInTextKey = keyof typeof twoFactorSignInText;

export function translateTwoFactorSignIn(key: TwoFactorSignInTextKey, language: ApplicationLanguage): string {
  return twoFactorSignInText[key][language];
}
