import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

const languages = { en: 0, fr: 1, ar: 2 } as const;
const messages = {
  entry: ["Entry", "Ligne", "القيد"],
  originalAccount: ["Original account", "Compte d’origine", "الحساب الأصلي"],
  proposedAccount: ["Proposed account", "Compte proposé", "الحساب المقترح"],
  debit: ["Debit USD", "Débit USD", "مدين بالدولار الأمريكي"],
  credit: ["Credit USD", "Crédit USD", "دائن بالدولار الأمريكي"],
  narration: ["Narration", "Libellé", "البيان"],
  otherSubledger: ["Other subledger", "Autre journal auxiliaire", "دفتر أستاذ فرعي آخر"],
  unchanged: ["Unchanged", "Inchangé", "دون تغيير"],
  cashPreserved: [
    "Cash credit unchanged: USD {0}",
    "Crédit de caisse inchangé : {0} USD",
    "دائن النقد دون تغيير: {0} دولار أمريكي",
  ],
  historicalRate: [
    "Historical rate: {0} CFA/USD. Evidence: {1}",
    "Taux historique : {0} CFA/USD. Justificatif : {1}",
    "سعر الصرف التاريخي: {0} فرنك إفريقي/دولار أمريكي. المستند: {1}",
  ],
  legacyVoucher: [
    "Reviewed legacy voucher adoption. No source tags or posting requests will be added.",
    "Reprise du justificatif historique vérifiée. Aucun marqueur de source ni aucune demande de comptabilisation ne seront ajoutés.",
    "تمت مراجعة اعتماد السند التاريخي. لن تُضاف وسوم مصدر أو طلبات ترحيل.",
  ],
  roundingEvidence: [
    "Evidenced settlement: CFA {0}; rounding residual: CFA {1}. No rounding entry will be posted.",
    "Règlement justifié : {0} CFA ; écart d’arrondi : {1} CFA. Aucune écriture d’arrondi ne sera comptabilisée.",
    "التسوية الموثقة: {0} فرنك إفريقي؛ فرق التقريب: {1} فرنك إفريقي. لن يُرحّل قيد للتقريب.",
  ],
  sameDayEvidence: [
    "Voucher narration and same-day ERP rate: {0}",
    "Libellé du justificatif et taux ERP du même jour : {0}",
    "بيان السند وسعر الصرف في النظام في اليوم نفسه: {0}",
  ],
  ownerEvidence: [
    "Owner-attested rate for {0}, not a same-day ERP rate record.",
    "Taux attesté par le propriétaire pour le {0}, non enregistré dans l’ERP à cette date.",
    "سعر الصرف أقرّه المالك بتاريخ {0}، وليس سجلاً في النظام في اليوم نفسه.",
  ],
  laterCorroboration: [
    "Later corroboration only: {0}, {1} CFA/USD.",
    "Confirmation ultérieure uniquement : le {0}, {1} CFA/USD.",
    "تأكيد لاحق فقط: {0}، بسعر {1} فرنك إفريقي/دولار أمريكي.",
  ],
  allocation: [
    "{0}: CFA {1} · historical book cost USD {2}",
    "{0} : {1} CFA · coût comptable historique {2} USD",
    "{0}: {1} فرنك إفريقي · التكلفة الدفترية التاريخية {2} دولار أمريكي",
  ],
  reviewTitle: [
    "Depot 1: link original payments",
    "Dépôt 1 : lier les paiements d’origine",
    "المستودع 1: ربط المدفوعات الأصلية",
  ],
  reviewHelp: [
    "Review the exact voucher entries and historical FX before converting. No cash is reposted.",
    "Vérifiez les lignes du justificatif et le taux de change historique avant la conversion. Aucun mouvement de caisse ne sera recomptabilisé.",
    "راجع قيود السند وسعر الصرف التاريخي قبل التحويل. لن تُرحّل حركة النقد مجدداً.",
  ],
  reviewedBatch: ["Reviewed batch JSON", "Lot vérifié (JSON)", "دفعة المراجعة (JSON)"],
  preview: [
    "Preview original and proposed entries",
    "Aperçu des lignes d’origine et proposées",
    "معاينة القيود الأصلية والمقترحة",
  ],
  disabled: [
    "Live conversion is disabled. You can review the proposed changes without posting.",
    "La conversion réelle est désactivée. Vous pouvez vérifier les modifications proposées sans les comptabiliser.",
    "التحويل الفعلي معطّل. يمكنك مراجعة التغييرات المقترحة دون ترحيلها.",
  ],
  confirm: [
    "I approve converting these four exact original payment entries.",
    "J’approuve la conversion de ces quatre lignes précises des paiements d’origine.",
    "أوافق على تحويل قيود الدفع الأصلية الأربعة المحددة.",
  ],
  convert: ["Convert reviewed batch", "Convertir le lot vérifié", "تحويل الدفعة المراجعة"],
  result: [
    "Linked {0} original payments. Cash change: USD {1}. New vouchers: {2}.",
    "{0} paiements d’origine liés. Variation de caisse : {1} USD. Nouveaux justificatifs : {2}.",
    "تم ربط {0} من المدفوعات الأصلية. التغيّر في النقد: {1} دولار أمريكي. السندات الجديدة: {2}.",
  ],
  draftTitle: ["Depot 1 contract draft", "Contrat brouillon du dépôt 1", "مسودة عقد المستودع 1"],
  draftHelp: [
    "Saves a review record only. It does not start a lease or create payable periods, payments or journals.",
    "Enregistre uniquement un document de révision. Aucun bail, aucune échéance, aucun paiement ni aucune écriture ne sont créés.",
    "يحفظ سجلاً للمراجعة فقط، دون بدء عقد إيجار أو إنشاء فترات استحقاق أو مدفوعات أو قيود يومية.",
  ],
  unitSummary: ["{0} · {1} · Unit #{2}", "{0} · {1} · Local nº {2}", "{0} · {1} · الوحدة رقم {2}"],
  startSummary: [
    "Starts {0} · calendar-month rent {1} {2}",
    "Début le {0} · loyer mensuel calendaire {1} {2}",
    "البداية {0} · إيجار الشهر التقويمي {1} {2}",
  ],
  openingSummary: [
    "January opening: {0} CFA · Prepaid asset #{1} · Expense #{2}",
    "Ouverture de janvier : {0} CFA · Actif payé d’avance nº {1} · Charge nº {2}",
    "رصيد افتتاح يناير: {0} فرنك إفريقي · الأصل المدفوع مقدماً رقم {1} · المصروف رقم {2}",
  ],
  tenant: ["Tenant name", "Nom du locataire", "اسم المستأجر"],
  unit: ["Depot 1 unit ID", "Identifiant du local du dépôt 1", "معرّف وحدة المستودع 1"],
  prepaidAsset: [
    "Prepaid asset account ID",
    "Identifiant du compte d’actif payé d’avance",
    "معرّف حساب الأصل المدفوع مقدماً",
  ],
  rentalExpense: [
    "Rental expense account ID",
    "Identifiant du compte de charges locatives",
    "معرّف حساب مصروف الإيجار",
  ],
  saveDraft: ["Save review draft", "Enregistrer le brouillon de révision", "حفظ مسودة المراجعة"],
  loadDraft: ["Load saved draft", "Charger le brouillon enregistré", "تحميل المسودة المحفوظة"],
  noDraft: [
    "No Depot 1 draft has been saved.",
    "Aucun brouillon du dépôt 1 n’a été enregistré.",
    "لم تُحفظ مسودة للمستودع 1.",
  ],
} as const satisfies Record<string, readonly [string, string, string]>;

export function maliDepotRentText(language: ApplicationLanguage) {
  const locale = languages[language];
  return (key: keyof typeof messages, ...values: (string | number)[]) =>
    messages[key][locale].replace(/\{(\d+)\}/g, (token, index: string) => String(values[Number(index)] ?? token));
}
