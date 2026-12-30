/** Why the offline copy on a PC did not save something; part of the catalogue in serverMessages.ts. */
export const OFFLINE_COPY_MESSAGES = {
  OFFLINE_PC_LOCAL_READ_ONLY: {
    en: "This can only be done online. Nothing was saved. Do it when the internet is back.",
    ar: "لا يمكن تنفيذ هذا إلا عبر الإنترنت. لم يُحفظ شيء. نفّذه عند عودة الإنترنت.",
    fr: "Cette action n’est possible qu’en ligne. Rien n’a été enregistré. Faites-la au retour d’Internet.",
  },
  OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED: {
    en: "This change can only be made online. Nothing was saved. Make it when the internet is back.",
    ar: "لا يمكن إجراء هذا التعديل إلا عبر الإنترنت. لم يُحفظ شيء. أجرِه عند عودة الإنترنت.",
    fr: "Cette modification n’est possible qu’en ligne. Rien n’a été enregistré. Faites-la au retour d’Internet.",
  },
  OFFLINE_PC_LOCAL_DELETE_NOT_SUPPORTED: {
    en: "This can only be deleted online. Nothing was deleted. Delete it when the internet is back.",
    ar: "لا يمكن حذف هذا إلا عبر الإنترنت. لم يُحذف شيء. احذفه عند عودة الإنترنت.",
    fr: "Cette suppression n’est possible qu’en ligne. Rien n’a été supprimé. Faites-la au retour d’Internet.",
  },
  OFFLINE_PC_LOCAL_SYNC_TOO_OLD: {
    en: "This PC has not synced for 2 days, so it cannot save new work. Connect it to the internet to continue.",
    ar: "لم تتم مزامنة هذا الجهاز منذ يومين، لذلك لا يمكنه حفظ عمل جديد. وصّله بالإنترنت للمتابعة.",
    fr: "Ce PC n’est plus synchronisé depuis 2 jours et ne peut pas enregistrer de nouveau travail. Connectez-le à Internet pour continuer.",
  },
  OFFLINE_PC_LOCAL_SYNC_BUSY: {
    en: "This PC is syncing. Nothing was saved. Try again in a moment.",
    ar: "تجري مزامنة هذا الجهاز. لم يُحفظ شيء. حاول مرة أخرى بعد قليل.",
    fr: "Ce PC se synchronise. Rien n’a été enregistré. Réessayez dans un instant.",
  },
  OFFLINE_PC_LOCAL_CAPTURE_FAILED: {
    en: "This PC could not save the entry. Try again.",
    ar: "تعذّر على هذا الجهاز حفظ القيد. حاول مرة أخرى.",
    fr: "Ce PC n’a pas pu enregistrer la saisie. Réessayez.",
  },
  OFFLINE_PC_LOCAL_FILE_TOO_LARGE: {
    en: "This file is too large to keep on this PC (10 MB at most). Nothing was saved. Upload it when the internet is back.",
    ar: "هذا الملف أكبر من أن يُحفظ على هذا الجهاز (الحد الأقصى 10 ميغابايت). لم يُحفظ شيء. ارفعه عند عودة الإنترنت.",
    fr: "Ce fichier est trop volumineux pour ce PC (10 Mo maximum). Rien n’a été enregistré. Envoyez-le au retour d’Internet.",
  },
  OFFLINE_PC_LOCAL_QUEUED: {
    en: "Saved on this PC. It will be sent when the internet is back.",
    ar: "حُفظ على هذا الجهاز. سيُرسل عند عودة الإنترنت.",
    fr: "Enregistré sur ce PC. L’envoi se fera au retour d’Internet.",
  },
  OFFLINE_PC_LOCAL_TWO_STEP_ACCOUNT: {
    en: "This account uses two-step verification and cannot sign in on the offline copy. Use another account.",
    ar: "يستخدم هذا الحساب التحقق بخطوتين ولا يمكنه تسجيل الدخول إلى النسخة غير المتصلة. استخدم حسابًا آخر.",
    fr: "Ce compte utilise la validation en deux étapes et ne peut pas se connecter à la copie hors ligne. Utilisez un autre compte.",
  },
} as const;
