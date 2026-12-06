import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackSalesMessages: readonly Phase3SharedUiEntry[] = [
  {
    en: "Original sack sale allocation is missing",
    ar: "توزيع بيع الكيس الأصلي مفقود",
    fr: "La répartition initiale de la vente du sac est manquante",
  },
  {
    en: "Original sale allocation does not reconcile to its sale line",
    ar: "لا يطابق توزيع البيع الأصلي بند البيع",
    fr: "La répartition initiale de la vente ne concorde pas avec sa ligne de vente",
  },
  {
    en: "Original legacy return portion is invalid",
    ar: "حصة المرتجع الأصلية من المخزون السابق غير صالحة",
    fr: "La part initiale du retour sur ancien stock est non valide",
  },
  {
    en: "Original tracked sale accounting voucher is missing",
    ar: "السند المحاسبي الأصلي للبيع المتتبَّع مفقود",
    fr: "La pièce comptable initiale de la vente suivie est manquante",
  },
  {
    en: "Original tracked sale accounting voucher is unavailable",
    ar: "السند المحاسبي الأصلي للبيع المتتبَّع غير متاح",
    fr: "La pièce comptable initiale de la vente suivie est indisponible",
  },
  {
    en: "Duplicate or orphaned tracked sale evidence",
    ar: "مستند البيع المتتبَّع مكرّر أو غير مرتبط بعملية بيع",
    fr: "Justificatif de vente suivie en double ou sans vente associée",
  },
  {
    en: "Original sale COGS and inventory journal do not reconcile to saved sack allocations",
    ar: "لا تتطابق قيود تكلفة المبيعات والمخزون الأصلية مع توزيعات الأكياس المحفوظة",
    fr: "Les écritures initiales du coût des ventes et du stock ne concordent pas avec les répartitions des sacs enregistrées",
  },
  {
    en: "Original sale booked cost changed",
    ar: "تغيّرت تكلفة البيع الأصلية المسجّلة",
    fr: "Le coût comptabilisé de la vente initiale a changé",
  },
  {
    en: "Restocked sack cost cannot reconcile to aggregate inventory precision",
    ar: "لا يمكن مطابقة تكلفة القطع المعادة مع الدقة المتاحة لإجمالي المخزون",
    fr: "Le coût des pièces remises en stock ne concorde pas à la précision du stock total",
  },
  {
    en: "Resolve negative tracked aggregate inventory before return",
    ar: "عالج الرصيد الإجمالي السالب للمخزون المتتبَّع قبل الإرجاع",
    fr: "Corrigez le solde négatif du stock suivi total avant le retour",
  },
  {
    en: "Returned inventory exceeds storage precision",
    ar: "يتجاوز المخزون المرتجع دقة التخزين",
    fr: "Le stock retourné dépasse la précision de stockage",
  },
  {
    en: "Untracked return cannot reconcile alongside sack stock",
    ar: "تعذّرت مطابقة المرتجع غير المتتبَّع مع مخزون الأكياس",
    fr: "Le retour non suivi ne peut pas être rapproché du stock de sacs",
  },
  {
    en: "Too many tracked sacks for one POS transaction",
    ar: "عدد الأكياس المتتبَّعة كبير لعملية واحدة في نقطة البيع",
    fr: "Trop de sacs suivis pour une seule opération de caisse",
  },
  {
    en: "Original sold sack is missing",
    ar: "الكيس المباع أصلاً مفقود",
    fr: "Le sac vendu initialement est introuvable",
  },
  {
    en: "Original sold allocation is missing",
    ar: "التوزيع الأصلي للقطع المبيعة مفقود",
    fr: "La répartition initiale des pièces vendues est manquante",
  },
  {
    en: "Original offload evidence is missing",
    ar: "مستند التفريغ الأصلي مفقود",
    fr: "Le justificatif du déchargement initial est manquant",
  },
  {
    en: "Sack location or inventory account changed; reconcile before moving stock",
    ar: "تغيّر موقع الكيس أو حساب مخزونه. طابق البيانات قبل نقل المخزون",
    fr: "Le site ou le compte de stock du sac a changé. Rapprochez les données avant de déplacer le stock",
  },
  { en: "Original sack reference changed", ar: "تغيّر مرجع الكيس الأصلي", fr: "La référence initiale du sac a changé" },
  { en: "Original pieces", ar: "القطع الأصلية", fr: "Pièces d’origine" },
  {
    en: "Pieces sold, net of returns",
    ar: "صافي القطع المبيعة بعد المرتجعات",
    fr: "Pièces vendues après déduction des retours",
  },
  { en: "Remaining pieces", ar: "القطع المتبقية", fr: "Pièces restantes" },
  { en: "Of remaining, in transit", ar: "من المتبقي، قطع قيد النقل", fr: "Dont pièces en transit" },
  { en: "Pieces written off", ar: "القطع المشطوبة", fr: "Pièces sorties pour perte" },
  { en: "Original sack cost", ar: "تكلفة الكيس الأصلية", fr: "Coût initial du sac" },
  { en: "Net sales revenue", ar: "صافي إيرادات المبيعات", fr: "Chiffre d’affaires net" },
  { en: "Cost of goods sold", ar: "تكلفة البضاعة المبيعة", fr: "Coût des marchandises vendues" },
  { en: "Realized gross profit", ar: "مجمل الربح المحقّق", fr: "Marge brute réalisée en valeur" },
  { en: "Gross profit margin", ar: "هامش الربح الإجمالي", fr: "Taux de marge brute" },
  { en: "Sell-through", ar: "نسبة المخزون المباع", fr: "Taux d’écoulement du stock" },
  { en: "Remaining inventory cost", ar: "تكلفة المخزون المتبقي", fr: "Coût du stock restant" },
  { en: "Cost of write-offs", ar: "تكلفة شطب المخزون", fr: "Coût des pertes de stock" },
  { en: "Sack profitability", ar: "ربحية الأكياس", fr: "Rentabilité des sacs" },
  {
    en: "Excel export requires the complete filtered sack and item results",
    ar: "يتطلب التصدير إلى Excel جميع نتائج الأكياس والأصناف المطابقة للتصفية",
    fr: "L’export Excel exige tous les sacs et articles correspondant aux filtres",
  },
  {
    en: "Item drilldown requires its source sack in the export",
    ar: "يتطلب عرض تفاصيل الصنف تضمين كيسه الأصلي في التصدير",
    fr: "Le détail d’un article exige la présence de son sac source dans l’export",
  },
  {
    en: "This item contains tracked sack pieces. Correct the original receipt or its stock document to preserve its history.",
    ar: "يتضمن هذا الصنف قطعاً متتبَّعة من أكياس. صحّح سند الاستلام الأصلي أو مستند حركة المخزون للحفاظ على السجل.",
    fr: "Cet article contient des pièces de sac suivies. Corrigez la réception initiale ou sa pièce de stock pour conserver l’historique.",
  },
  {
    en: "Original booked sack return cost is unavailable",
    ar: "التكلفة الأصلية المسجّلة للقطع المرتجعة من الكيس غير متاحة",
    fr: "Le coût comptabilisé initial du retour de sac est indisponible",
  },
  { en: "Return item was not created", ar: "لم يُنشأ بند المرتجع", fr: "La ligne de retour n’a pas été créée" },
  { en: "Invalid sale source identity", ar: "معرّف مصدر البيع غير صالح", fr: "Identifiant source de vente non valide" },
  {
    en: "Exact stock value disagrees with remaining quantity",
    ar: "لا تتطابق قيمة المخزون الدقيقة مع الكمية المتبقية",
    fr: "La valeur exacte du stock ne concorde pas avec la quantité restante",
  },
];
