import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackAccessMessages: readonly Phase3SharedUiEntry[] = [
  {
    en: "Exchange request ID already used for a different operation",
    ar: "استُخدم معرّف الاستبدال لعملية أخرى",
    fr: "Cet identifiant d’échange a déjà servi à une autre opération",
  },
  {
    en: "Exchange location must match the original exchange location",
    ar: "يجب أن يطابق الموقع موقع الاستبدال الأصلي",
    fr: "Le site doit correspondre au site de l’échange initial",
  },
  {
    en: "The active Retail company has changed.",
    ar: "تغيّرت شركة التجزئة النشطة.",
    fr: "La société de vente au détail active a changé.",
  },
  {
    en: "Cancellation request ID already used for a different operation",
    ar: "استُخدم معرّف الإلغاء لعملية أخرى",
    fr: "Cet identifiant d’annulation a déjà servi à une autre opération",
  },
  {
    en: "Import key was already used with different stock",
    ar: "استُخدم مفتاح الاستيراد لمخزون مختلف",
    fr: "Cette clé d’import a déjà servi pour un stock différent",
  },
  {
    en: "The inventory ledger requires company-wide Retail access.",
    ar: "يتطلب دفتر أستاذ المخزون صلاحية على مستوى شركة التجزئة.",
    fr: "Le grand livre des stocks exige un accès à toute la société de vente au détail.",
  },
  {
    en: "This report requires company-wide Retail access.",
    ar: "يتطلب هذا التقرير صلاحية على مستوى شركة التجزئة.",
    fr: "Ce rapport exige un accès à toute la société de vente au détail.",
  },
  {
    en: "Unrestricted Retail administrator access is required for sack intake",
    ar: "يتطلب استلام الأكياس صلاحيات مدير تجزئة غير مقيّدة",
    fr: "La réception de sacs exige les droits d’administrateur sans restriction en vente au détail",
  },
  { en: "Sack intake not found", ar: "لم يُعثر على سجل استلام الكيس", fr: "Réception de sac introuvable" },
  {
    en: "Financial sack confirmation is disabled pending accounting integration verification",
    ar: "تأكيد الأكياس مالياً معطّل إلى حين التحقق من التكامل المحاسبي",
    fr: "La confirmation financière des sacs est désactivée en attendant la vérification de l’intégration comptable",
  },
  {
    en: "Sack submission is disabled until receiving-stock protections and accounting verification are complete",
    ar: "اعتماد الأكياس معطّل إلى حين اكتمال التحقق من ضوابط مخزون الاستلام والمحاسبة",
    fr: "La validation des sacs est désactivée jusqu’à la vérification des contrôles du stock reçu et de la comptabilité",
  },
  {
    en: "Sack offload is disabled pending complete stock-writer and accounting verification",
    ar: "تفريغ الأكياس معطّل إلى حين التحقق من جميع عمليات تحديث المخزون والمحاسبة",
    fr: "Le déchargement des sacs est désactivé en attendant la vérification de toutes les écritures de stock et de la comptabilité",
  },
  {
    en: "Sack reversal is disabled pending accounting integration verification",
    ar: "عكس قيود الأكياس معطّل إلى حين التحقق من التكامل المحاسبي",
    fr: "La contrepassation des sacs est désactivée en attendant la vérification de l’intégration comptable",
  },
  {
    en: "Owner approval is required for financial sack reversal",
    ar: "يتطلب عكس قيود الكيس المالية موافقة المالك",
    fr: "L’accord du propriétaire est requis pour contrepasser les écritures du sac",
  },
  {
    en: "This report is available only in the active Retail company.",
    ar: "هذا التقرير متاح فقط في شركة التجزئة النشطة.",
    fr: "Ce rapport est réservé à la société de vente au détail active.",
  },
  {
    en: "This report is limited to your assigned location.",
    ar: "يقتصر هذا التقرير على الموقع المعيّن لك.",
    fr: "Ce rapport est limité au site qui vous est affecté.",
  },
  {
    en: "Unable to prepare the sack profitability report.",
    ar: "تعذّر إعداد تقرير ربحية الأكياس.",
    fr: "Impossible de préparer le rapport de rentabilité des sacs.",
  },
  {
    en: "Offload history exceeds supported verification size",
    ar: "يتجاوز سجل التفريغ الحجم الذي يمكن التحقق منه",
    fr: "L’historique de déchargement dépasse la capacité de vérification",
  },
  {
    en: "Unexpected prior offload events",
    ar: "توجد عمليات تفريغ سابقة غير متوقعة",
    fr: "Événements de déchargement antérieurs inattendus",
  },
  {
    en: "Prior offload events are missing",
    ar: "بعض عمليات التفريغ السابقة مفقودة",
    fr: "Des événements de déchargement antérieurs sont manquants",
  },
  {
    en: "Prior offload event ownership or account mapping changed",
    ar: "تغيّرت ملكية عملية تفريغ سابقة أو الحسابات المرتبطة بها",
    fr: "Le propriétaire ou les comptes associés à un déchargement antérieur ont changé",
  },
  {
    en: "Prior offload piece allocation changed",
    ar: "تغيّر توزيع قطع عملية تفريغ سابقة",
    fr: "L’affectation des pièces d’un déchargement antérieur a changé",
  },
  {
    en: "Prior offload cumulative value changed",
    ar: "تغيّرت القيمة التراكمية لعملية تفريغ سابقة",
    fr: "La valeur cumulée d’un déchargement antérieur a changé",
  },
  {
    en: "Prior offload has an unexpected journal",
    ar: "تحتوي عملية تفريغ سابقة على قيد غير متوقع",
    fr: "Un déchargement antérieur comporte une écriture inattendue",
  },
  {
    en: "Prior offload events do not reconcile to sack state",
    ar: "لا تتطابق عمليات التفريغ السابقة مع حالة الكيس",
    fr: "Les déchargements antérieurs ne concordent pas avec l’état du sac",
  },
  {
    en: "Duplicate offloaded piece range",
    ar: "نطاق القطع المفرّغة مكرّر",
    fr: "Plage de pièces déchargées en double",
  },
  {
    en: "Prior offload history does not cover the current moved pieces",
    ar: "لا يغطي سجل التفريغ كل القطع المنقولة حالياً",
    fr: "L’historique de déchargement ne couvre pas toutes les pièces actuellement déplacées",
  },
  {
    en: "Duplicate prior offload journal",
    ar: "قيد تفريغ سابق مكرّر",
    fr: "Écriture de déchargement antérieur en double",
  },
  {
    en: "Prior offload journal is missing, reversed or inconsistent",
    ar: "قيد تفريغ سابق مفقود أو معكوس أو غير متطابق",
    fr: "Une écriture de déchargement antérieur est manquante, contrepassée ou incohérente",
  },
  {
    en: "Pending sack already has a reclassification posting; reconcile before submitting",
    ar: "للكيس المعلّق قيد إعادة تصنيف قائم. طابقه قبل الاعتماد",
    fr: "Le sac en attente possède déjà une écriture de reclassement. Rapprochez-la avant de valider",
  },
  {
    en: "Zero-cost sack has unexpected accounting evidence",
    ar: "للكيس عديم التكلفة مستندات محاسبية غير متوقعة",
    fr: "Le sac à coût nul présente des justificatifs comptables inattendus",
  },
  {
    en: "Original pending sack posting identity is missing or inconsistent",
    ar: "معرّف القيد الأصلي للكيس المعلّق مفقود أو غير متطابق",
    fr: "L’identifiant de l’écriture initiale du sac en attente est manquant ou incohérent",
  },
  {
    en: "Original pending sack voucher is unavailable or reversed",
    ar: "السند الأصلي للكيس المعلّق غير متاح أو معكوس",
    fr: "La pièce comptable initiale du sac en attente est indisponible ou contrepassée",
  },
  {
    en: "Pending sack inventory account is not the active registered asset",
    ar: "حساب مخزون الأكياس المعلّقة لا يطابق حساب الأصل النشط المسجّل",
    fr: "Le compte de stock des sacs en attente ne correspond pas à l’actif enregistré actif",
  },
  {
    en: "Pending sack journal must contain exactly two original sides",
    ar: "يجب أن يتكوّن قيد الكيس المعلّق من طرفين أصليين بالضبط",
    fr: "L’écriture du sac en attente doit comporter exactement deux lignes d’origine",
  },
  {
    en: "Original supplier posting is not the frozen USD Factory payable",
    ar: "قيد المورد الأصلي لا يطابق مستحق المصنع المثبّت بالدولار الأمريكي",
    fr: "L’écriture fournisseur initiale ne correspond pas à la dette usine figée en USD",
  },
  {
    en: "Original pending asset and supplier credit do not reconcile to sack cost",
    ar: "لا يتطابق الأصل المعلّق الأصلي والمبلغ الدائن للمورد مع تكلفة الكيس",
    fr: "L’actif en attente et le crédit fournisseur initiaux ne concordent pas avec le coût du sac",
  },
  {
    en: "Receiving inventory account changed since submission; reconcile before offloading",
    ar: "تغيّر حساب مخزون الاستلام منذ الاعتماد. طابقه قبل التفريغ",
    fr: "Le compte de stock de réception a changé depuis la validation. Rapprochez-le avant le déchargement",
  },
  {
    en: "Receiving inventory account is not an active non-pending company asset",
    ar: "يجب أن يكون حساب مخزون الاستلام حساب أصل نشطاً وغير معلّق في الشركة",
    fr: "Le compte de stock de réception doit être un actif actif et non en attente de la société",
  },
  {
    en: "Zero-cost sack has unexpected reclassification evidence",
    ar: "للكيس عديم التكلفة مستندات إعادة تصنيف غير متوقعة",
    fr: "Le sac à coût nul présente un reclassement inattendu",
  },
  {
    en: "Sack submission posting identity is missing",
    ar: "معرّف قيد اعتماد الكيس مفقود",
    fr: "L’identifiant de l’écriture de validation du sac est manquant",
  },
  {
    en: "Receiving inventory journal is missing, changed or reversed",
    ar: "قيد مخزون الاستلام مفقود أو معدّل أو معكوس",
    fr: "L’écriture de stock de réception est manquante, modifiée ou contrepassée",
  },
  {
    en: "Submission journal no longer reconciles to the exact sack asset",
    ar: "لم يعد قيد الاعتماد يطابق قيمة أصل الكيس بدقة",
    fr: "L’écriture de validation ne concorde plus avec la valeur exacte du sac en stock",
  },
  {
    en: "Sack or invoice already received through pending sack management",
    ar: "سبق استلام هذا الكيس أو هذه الفاتورة عبر إدارة الأكياس المعلّقة",
    fr: "Ce sac ou cette facture a déjà été reçu via la gestion des sacs en attente",
  },
];
