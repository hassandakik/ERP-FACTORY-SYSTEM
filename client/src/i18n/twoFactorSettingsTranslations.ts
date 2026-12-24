import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

/** Text for the two-step sign-in card in My Settings and the admin reset in Settings -> Users. */
const twoFactorSettingsText = {
  title: {
    en: "Two-step sign-in",
    ar: "تسجيل الدخول بخطوتين",
    fr: "Connexion en deux étapes",
  },
  description: {
    en: "After your password, sign-in also asks for a 6-digit code from an authenticator app on your phone, so a stolen password alone cannot open your account.",
    ar: "بعد كلمة المرور، يطلب تسجيل الدخول أيضًا رمزًا من 6 أرقام من تطبيق مصادقة على هاتفك، حتى لا تكفي كلمة مرور مسروقة وحدها لفتح حسابك.",
    fr: "Après votre mot de passe, la connexion demande aussi un code à 6 chiffres d’une application d’authentification sur votre téléphone : un mot de passe volé ne suffit plus pour ouvrir votre compte.",
  },
  statusOn: {
    en: "Turned on",
    ar: "مفعّل",
    fr: "Activée",
  },
  statusOff: {
    en: "Turned off",
    ar: "غير مفعّل",
    fr: "Désactivée",
  },
  enabledSince: {
    en: "Set up on {date}.",
    ar: "تم الإعداد في {date}.",
    fr: "Configurée le {date}.",
  },
  codesRemaining: {
    en: "{count} of 10 recovery codes left.",
    ar: "تبقّى {count} من 10 رموز استرداد.",
    fr: "Il reste {count} codes de récupération sur 10.",
  },
  requiredNotice: {
    en: "Your role must use two-step sign-in. If you do not set it up here, you will be asked to at your next sign-in.",
    ar: "يجب أن يستخدم دورك تسجيل الدخول بخطوتين. إذا لم تقم بإعداده هنا، فسيُطلب منك ذلك عند تسجيل الدخول التالي.",
    fr: "Votre rôle doit utiliser la connexion en deux étapes. Si vous ne la configurez pas ici, elle vous sera demandée à la prochaine connexion.",
  },
  notEnforcedNotice: {
    en: "Two-step sign-in is switched off on this server, so sign-in does not ask for the code yet. Your app stays set up and is used as soon as it is switched on.",
    ar: "تسجيل الدخول بخطوتين متوقف على هذا الخادم، لذلك لا يُطلب الرمز بعد عند تسجيل الدخول. يبقى تطبيقك معدًّا ويُستخدم فور تفعيله.",
    fr: "La connexion en deux étapes est désactivée sur ce serveur : le code n’est donc pas encore demandé. Votre application reste configurée et sera utilisée dès son activation.",
  },
  setUp: {
    en: "Set up authenticator app",
    ar: "إعداد تطبيق المصادقة",
    fr: "Configurer l’application d’authentification",
  },
  scanIntro: {
    en: "Scan this code with an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code it shows.",
    ar: "امسح هذا الرمز باستخدام تطبيق مصادقة مثل Google Authenticator أو Microsoft Authenticator أو 1Password، ثم أدخل الرمز المكوّن من 6 أرقام الذي يظهر فيه.",
    fr: "Scannez ce code avec une application d’authentification comme Google Authenticator, Microsoft Authenticator ou 1Password, puis saisissez le code à 6 chiffres affiché.",
  },
  manualKey: {
    en: "Or enter this key in the app:",
    ar: "أو أدخل هذا المفتاح في التطبيق:",
    fr: "Ou saisissez cette clé dans l’application :",
  },
  codeLabel: {
    en: "6-digit code",
    ar: "رمز من 6 أرقام",
    fr: "Code à 6 chiffres",
  },
  codeOrRecoveryLabel: {
    en: "6-digit code or a recovery code",
    ar: "رمز من 6 أرقام أو رمز استرداد",
    fr: "Code à 6 chiffres ou code de récupération",
  },
  confirm: {
    en: "Turn on",
    ar: "تفعيل",
    fr: "Activer",
  },
  cancel: {
    en: "Cancel",
    ar: "إلغاء",
    fr: "Annuler",
  },
  newCodes: {
    en: "New recovery codes",
    ar: "رموز استرداد جديدة",
    fr: "Nouveaux codes de récupération",
  },
  newCodesIntro: {
    en: "Enter a code from your authenticator app. The old recovery codes stop working.",
    ar: "أدخل رمزًا من تطبيق المصادقة. ستتوقف رموز الاسترداد القديمة عن العمل.",
    fr: "Saisissez un code de votre application d’authentification. Les anciens codes de récupération ne fonctionneront plus.",
  },
  makeCodes: {
    en: "Make new codes",
    ar: "إنشاء رموز جديدة",
    fr: "Générer de nouveaux codes",
  },
  remove: {
    en: "Turn off",
    ar: "إيقاف",
    fr: "Désactiver",
  },
  removeIntro: {
    en: "Enter a code from your authenticator app, or a recovery code if you no longer have the app.",
    ar: "أدخل رمزًا من تطبيق المصادقة، أو رمز استرداد إذا لم يعد التطبيق لديك.",
    fr: "Saisissez un code de votre application d’authentification, ou un code de récupération si vous n’avez plus l’application.",
  },
  removeRequiredWarning: {
    en: "Your role must use two-step sign-in, so you will set up a new app at your next sign-in.",
    ar: "يجب أن يستخدم دورك تسجيل الدخول بخطوتين، لذلك ستقوم بإعداد تطبيق جديد عند تسجيل الدخول التالي.",
    fr: "Votre rôle doit utiliser la connexion en deux étapes : vous configurerez une nouvelle application à la prochaine connexion.",
  },
  recoveryIntro: {
    en: "Save these recovery codes somewhere safe. Each one signs you in once if you lose your phone. They are shown only now.",
    ar: "احفظ رموز الاسترداد هذه في مكان آمن. كل رمز يتيح لك تسجيل الدخول مرة واحدة إذا فقدت هاتفك. تظهر الآن فقط.",
    fr: "Conservez ces codes de récupération en lieu sûr. Chacun permet une connexion si vous perdez votre téléphone. Ils ne sont affichés que maintenant.",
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
  done: {
    en: "I have saved them",
    ar: "لقد حفظتها",
    fr: "Je les ai enregistrés",
  },
  turnedOn: {
    en: "Two-step sign-in is on.",
    ar: "تم تفعيل تسجيل الدخول بخطوتين.",
    fr: "La connexion en deux étapes est activée.",
  },
  turnedOff: {
    en: "Two-step sign-in is off.",
    ar: "تم إيقاف تسجيل الدخول بخطوتين.",
    fr: "La connexion en deux étapes est désactivée.",
  },
  wrongCode: {
    en: "That code is not correct. Check the time on your phone and try again.",
    ar: "هذا الرمز غير صحيح. تحقق من الوقت على هاتفك وحاول مرة أخرى.",
    fr: "Ce code est incorrect. Vérifiez l’heure de votre téléphone et réessayez.",
  },
  locked: {
    en: "Too many wrong codes. Try again in 15 minutes.",
    ar: "رموز خاطئة كثيرة جدًا. حاول مرة أخرى بعد 15 دقيقة.",
    fr: "Trop de codes incorrects. Réessayez dans 15 minutes.",
  },
  expired: {
    en: "The setup took too long. Start again.",
    ar: "استغرق الإعداد وقتًا طويلًا. ابدأ من جديد.",
    fr: "La configuration a pris trop de temps. Recommencez.",
  },
  failed: {
    en: "That did not work. Please try again.",
    ar: "لم ينجح ذلك. يرجى المحاولة مرة أخرى.",
    fr: "Cela n’a pas fonctionné. Veuillez réessayer.",
  },
  confirmPasswordAction: {
    en: "Change two-step sign-in",
    ar: "تغيير تسجيل الدخول بخطوتين",
    fr: "Modifier la connexion en deux étapes",
  },
  adminReset: {
    en: "Reset two-step sign-in",
    ar: "إعادة تعيين تسجيل الدخول بخطوتين",
    fr: "Réinitialiser la connexion en deux étapes",
  },
  adminResetTitle: {
    en: "Reset two-step sign-in for {name}?",
    ar: "إعادة تعيين تسجيل الدخول بخطوتين لـ {name}؟",
    fr: "Réinitialiser la connexion en deux étapes de {name} ?",
  },
  adminResetBody: {
    en: "Use this when they lost their phone. Their authenticator app and recovery codes are removed. If their role must use two-step sign-in, they set up a new app at their next sign-in. They are told by an account alert.",
    ar: "استخدم هذا عندما يفقد المستخدم هاتفه. تتم إزالة تطبيق المصادقة ورموز الاسترداد. إذا كان دوره يتطلب تسجيل الدخول بخطوتين، فسيُعِدّ تطبيقًا جديدًا عند تسجيل الدخول التالي. ويُبلَّغ بتنبيه أمان الحساب.",
    fr: "À utiliser en cas de téléphone perdu. Son application d’authentification et ses codes de récupération sont supprimés. Si son rôle exige la connexion en deux étapes, il configurera une nouvelle application à la prochaine connexion. Il en est informé par une alerte de sécurité.",
  },
  adminResetDone: {
    en: "Two-step sign-in was reset.",
    ar: "تمت إعادة تعيين تسجيل الدخول بخطوتين.",
    fr: "La connexion en deux étapes a été réinitialisée.",
  },
  adminResetNotEnrolled: {
    en: "This user has no authenticator app set up.",
    ar: "لا يوجد تطبيق مصادقة معدّ لهذا المستخدم.",
    fr: "Cet utilisateur n’a pas d’application d’authentification configurée.",
  },
} as const satisfies Record<string, Record<ApplicationLanguage, string>>;

export type TwoFactorSettingsTextKey = keyof typeof twoFactorSettingsText;

export function translateTwoFactorSettings(
  key: TwoFactorSettingsTextKey,
  language: ApplicationLanguage,
  values: Record<string, string | number> = {}
): string {
  return twoFactorSettingsText[key][language].replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match
  );
}
