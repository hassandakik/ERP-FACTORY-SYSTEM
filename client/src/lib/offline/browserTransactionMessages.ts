// These messages may be used before the language provider mounts (mutation cache).
const messages = {
  saveDraft: [
    "Save these inputs as an offline draft, replacing the previous draft for this form?",
    "Enregistrer ces données hors ligne et remplacer le brouillon précédent de ce formulaire ?",
    "حفظ هذه البيانات كمسودة دون اتصال واستبدال المسودة السابقة لهذا النموذج؟",
  ],
  restoreDraft: [
    "Replace the current form inputs with the saved draft?",
    "Remplacer les données du formulaire par le brouillon enregistré ?",
    "استبدال بيانات النموذج الحالي بالمسودة المحفوظة؟",
  ],
  discardDraft: [
    "Discard this device's saved draft? This will not change any posted record.",
    "Supprimer le brouillon de cet appareil ? Les écritures validées resteront inchangées.",
    "حذف المسودة المحفوظة على هذا الجهاز؟ لن تتغير أي سجلات مرحّلة.",
  ],
  searchRecords: ["Search saved records", "Rechercher dans les données enregistrées", "البحث في السجلات المحفوظة"],

  queued: ["Saved on this device", "Enregistré sur cet appareil", "تم الحفظ على هذا الجهاز"],
  duplicate: [
    "Already saved. No second entry was created.",
    "Déjà enregistré. Aucun doublon créé.",
    "محفوظ مسبقاً. لم يتم إنشاء قيد مكرر.",
  ],
  pending: ["Pending server confirmation", "En attente de confirmation du serveur", "بانتظار تأكيد الخادم"],
  saved: ["Server confirmation received", "Confirmation du serveur reçue", "تم استلام تأكيد الخادم"],
  failed: [
    "Review the entry in Offline mode",
    "Vérifiez la saisie en mode hors ligne",
    "راجع العملية في وضع عدم الاتصال",
  ],
  refused: ["Could not save offline", "Enregistrement hors ligne impossible", "تعذّر الحفظ دون اتصال"],
  unlock: [
    "Prepare and unlock this company while connected.",
    "Préparez et déverrouillez cette société en ligne.",
    "حضّر هذه الشركة وافتحها أثناء الاتصال.",
  ],
  invalid: [
    "This entry has missing or unsupported fields. Review it or reconnect to save.",
    "Des champs manquent ou sont incompatibles. Vérifiez la saisie ou reconnectez-vous.",
    "هناك حقول ناقصة أو غير مدعومة. راجع العملية أو اتصل للحفظ.",
  ],
  access: [
    "Check your account, company and location before saving.",
    "Vérifiez le compte, la société et le site avant d’enregistrer.",
    "تحقّق من الحساب والشركة والموقع قبل الحفظ.",
  ],
  changed: [
    "The entry or session changed. Review the latest status.",
    "La saisie ou la session a changé. Vérifiez le dernier état.",
    "تغيّرت العملية أو الجلسة. راجع الحالة الأخيرة.",
  ],
  connection: [
    "Connection changed. Review the entry and try again.",
    "La connexion a changé. Vérifiez puis réessayez.",
    "تغيّر الاتصال. راجع العملية وحاول مجدداً.",
  ],
  readonly: [
    "Saved workspaces are read-only. Reconnect to enter transactions.",
    "Cet espace est en lecture seule. Reconnectez-vous pour saisir des opérations.",
    "مساحة العمل المحفوظة للقراءة فقط. اتصل لتسجيل العمليات.",
  ],
  receipt: [
    "Posting is unconfirmed. Retry the same entry without entering it again.",
    "Écriture non confirmée. Réessayez sans créer une nouvelle saisie.",
    "الترحيل غير مؤكد. أعد المحاولة لنفس العملية دون إدخالها مجدداً.",
  ],
  review: [
    "Check this reference against the server before taking any further action.",
    "Vérifiez cette référence sur le serveur avant toute autre action.",
    "تحقّق من هذا المرجع على الخادم قبل أي إجراء آخر.",
  ],
  legacy: [
    "Older entry held for recovery. It will not be submitted automatically.",
    "Ancienne saisie à récupérer. Aucun envoi automatique.",
    "عملية سابقة محفوظة للاسترداد. لن يتم إرسالها تلقائياً.",
  ],
  discardHold: [
    "Discard is unconfirmed. Reconnect and retry discard.",
    "Abandon non confirmé. Reconnectez-vous et réessayez d’abandonner.",
    "الإلغاء غير مؤكد. اتصل وحاول الإلغاء مجدداً.",
  ],
  discard: [
    "Discard this entry? This cannot reverse a posted transaction.",
    "Abandonner cette saisie ? Une écriture déjà passée reste comptabilisée.",
    "إلغاء هذه العملية؟ لا يمكن التراجع عن عملية مرحّلة بهذه الطريقة.",
  ],
  approve: [
    "Request approval of this conflict and send the entry again?",
    "Demander la validation de ce conflit et renvoyer la saisie ?",
    "طلب الموافقة على هذا التعارض وإعادة إرسال العملية؟",
  ],
  posted: [
    "The server already posted this transaction. It was kept.",
    "Opération déjà comptabilisée sur le serveur et conservée.",
    "سبق للخادم ترحيل هذه العملية. تم الاحتفاظ بها.",
  ],
  export: [
    "Download an unencrypted copy of the pending entries? Keep the file private.",
    "Télécharger une copie non chiffrée des saisies en attente ? Gardez ce fichier confidentiel.",
    "تنزيل نسخة غير مشفرة من العمليات المعلقة؟ احفظ الملف بسرية.",
  ],
  more: ["Show more entries", "Afficher plus de saisies", "عرض المزيد من العمليات"],
} as const;

export function browserText(key: keyof typeof messages) {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang.slice(0, 2);
  return messages[key][lang === "fr" ? 1 : lang === "ar" ? 2 : 0];
}

const reasons = new Map<string, keyof typeof messages>([
  ["OFFLINE_COLD_START_READ_ONLY", "readonly"],
  ["OFFLINE_ACTOR_NOT_PREPARED", "unlock"],
  ["OFFLINE_BROWSER_INPUT_INVALID", "invalid"],
  ["OFFLINE_UNSAFE_PAYLOAD", "invalid"],
  ["OFFLINE_PAYLOAD_TOO_LARGE", "invalid"],
  ["OFFLINE_SCOPE_MISMATCH", "access"],
  ["OFFLINE_BROWSER_ACCESS_DENIED", "access"],
  ["OFFLINE_CONNECTION_CHANGED", "connection"],
  ["OFFLINE_RECORD_CHANGED", "changed"],
  ["OFFLINE_BROWSER_DIVERGENT_REPLAY", "review"],
  ["OFFLINE_BROWSER_LOCAL_REF_REUSED", "review"],
  ["OFFLINE_RECEIPT_UNVERIFIED", "receipt"],
  ["OFFLINE_DELIVERY_UNCERTAIN", "receipt"],
  ["OFFLINE_UNSENT_LEGACY", "legacy"],
  ["OFFLINE_RECORD_LEGACY", "legacy"],
  ["OFFLINE_UNSENT_UNREADABLE", "review"],
  ["OFFLINE_RECORD_UNREADABLE", "review"],
  ["OFFLINE_DISCARD_PENDING", "discardHold"],
]);

export function browserReason(code: string | undefined): string | null {
  const key = code && reasons.get(code);
  return key ? browserText(key) : null;
}
