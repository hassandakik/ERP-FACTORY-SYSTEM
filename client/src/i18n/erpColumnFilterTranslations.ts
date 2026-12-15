import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

type Entry = { en: string; ar: string; fr: string };

export const erpColumnFilterTranslations: readonly Entry[] = [
  { en: "Clear column filters", ar: "مسح عوامل تصفية الأعمدة", fr: "Effacer les filtres de colonnes" },
  {
    en: "Monthly stock movement column controls",
    ar: "عناصر تحكم أعمدة حركة المخزون الشهرية",
    fr: "Contrôles des colonnes des mouvements mensuels",
  },
  {
    en: "Stock Query column controls",
    ar: "عناصر تحكم أعمدة استعلام المخزون",
    fr: "Contrôles des colonnes de consultation du stock",
  },
  {
    en: "Stock transfer column controls",
    ar: "عناصر تحكم أعمدة تحويل المخزون",
    fr: "Contrôles des colonnes de transfert de stock",
  },
  {
    en: "Truck report column controls",
    ar: "عناصر تحكم أعمدة تقرير الشاحنات",
    fr: "Contrôles des colonnes du rapport des camions",
  },
  { en: "Column filters / sort", ar: "تصفية الأعمدة / الترتيب", fr: "Filtres de colonnes / tri" },
  { en: "Inventory column filters", ar: "عوامل تصفية أعمدة المخزون", fr: "Filtres des colonnes d’inventaire" },
  {
    en: "Location item column filters",
    ar: "عوامل تصفية أعمدة أصناف الموقع",
    fr: "Filtres des colonnes d’articles du site",
  },
  {
    en: "Stock group column filters",
    ar: "عوامل تصفية أعمدة مجموعة المخزون",
    fr: "Filtres des colonnes du groupe de stock",
  },
  {
    en: "Stock movement transaction column controls",
    ar: "عناصر تحكم أعمدة معاملات حركة المخزون",
    fr: "Contrôles des colonnes des mouvements de stock",
  },
  {
    en: "Container item column filters",
    ar: "عوامل تصفية أعمدة أصناف الحاوية",
    fr: "Filtres des colonnes d’articles du conteneur",
  },
  {
    en: "POS customer column filters",
    ar: "عوامل تصفية أعمدة عملاء نقاط البيع",
    fr: "Filtres des colonnes clients PDV",
  },
  {
    en: "POS customer statement filters",
    ar: "عوامل تصفية كشف حساب عميل نقاط البيع",
    fr: "Filtres du relevé client PDV",
  },
  {
    en: "Transfer order column filters",
    ar: "عوامل تصفية أعمدة أوامر التحويل",
    fr: "Filtres des colonnes des ordres de transfert",
  },
  {
    en: "POS price list column filters",
    ar: "عوامل تصفية أعمدة قائمة أسعار نقاط البيع",
    fr: "Filtres des colonnes de la liste de prix PDV",
  },
  { en: "Transfer item filters", ar: "عوامل تصفية أصناف التحويل", fr: "Filtres des articles transférés" },
  {
    en: "Product inventory column filters",
    ar: "عوامل تصفية أعمدة مخزون المنتجات",
    fr: "Filtres des colonnes du stock produit",
  },
  {
    en: "Sales history column controls",
    ar: "عناصر تحكم أعمدة سجل المبيعات",
    fr: "Contrôles des colonnes de l’historique des ventes",
  },
  {
    en: "Stock count report column controls",
    ar: "عناصر تحكم أعمدة تقرير جرد المخزون",
    fr: "Contrôles des colonnes du rapport de comptage",
  },
  {
    en: "Stock count session column controls",
    ar: "عناصر تحكم أعمدة جلسة جرد المخزون",
    fr: "Contrôles des colonnes de session de comptage",
  },
  {
    en: "Finalized stock-count line filters",
    ar: "عوامل تصفية أسطر الجرد النهائي",
    fr: "Filtres des lignes de comptage finalisées",
  },
  { en: "Variance column filters", ar: "عوامل تصفية أعمدة الفروقات", fr: "Filtres des colonnes d’écart" },
  {
    en: "No customers match these column rules.",
    ar: "لا يوجد عملاء يطابقون قواعد الأعمدة هذه.",
    fr: "Aucun client ne correspond à ces règles de colonnes.",
  },
  {
    en: "No transactions match these column rules.",
    ar: "لا توجد معاملات تطابق قواعد الأعمدة هذه.",
    fr: "Aucune transaction ne correspond à ces règles de colonnes.",
  },
  {
    en: "No transfer orders match these column rules",
    ar: "لا توجد أوامر تحويل تطابق قواعد الأعمدة هذه",
    fr: "Aucun ordre de transfert ne correspond à ces règles",
  },
  {
    en: "No price-list items match these column rules.",
    ar: "لا توجد أصناف في قائمة الأسعار تطابق هذه القواعد.",
    fr: "Aucun article de prix ne correspond à ces règles.",
  },
  {
    en: "No transfer items match these column rules.",
    ar: "لا توجد أصناف تحويل تطابق هذه القواعد.",
    fr: "Aucun article transféré ne correspond à ces règles.",
  },
  {
    en: "No finalized count lines match these column rules.",
    ar: "لا توجد أسطر جرد نهائية تطابق هذه القواعد.",
    fr: "Aucune ligne finalisée ne correspond à ces règles.",
  },
  {
    en: "No count lines match these filters.",
    ar: "لا توجد أسطر جرد تطابق عوامل التصفية.",
    fr: "Aucune ligne de comptage ne correspond aux filtres.",
  },
  {
    en: "Container results do not match your assigned location",
    ar: "نتائج الحاوية لا تطابق موقعك المعيّن",
    fr: "Les résultats du conteneur ne correspondent pas à votre site",
  },
  {
    en: "Could not load the complete container list",
    ar: "تعذر تحميل قائمة الحاويات الكاملة",
    fr: "Impossible de charger la liste complète des conteneurs",
  },
  {
    en: "Could not verify the complete variance report for this count.",
    ar: "تعذر التحقق من تقرير الفروقات الكامل لهذا الجرد.",
    fr: "Impossible de vérifier le rapport d’écart complet de ce comptage.",
  },
  { en: "Highest Price Sold", ar: "أعلى سعر بيع", fr: "Prix de vente le plus élevé" },
  { en: "Lowest Price Sold", ar: "أدنى سعر بيع", fr: "Prix de vente le plus bas" },
  { en: "Departure date saved", ar: "تم حفظ تاريخ المغادرة", fr: "Date de départ enregistrée" },
  {
    en: "Could not save departure date",
    ar: "تعذر حفظ تاريخ المغادرة",
    fr: "Impossible d’enregistrer la date de départ",
  },
  { en: "Selected stock group", ar: "مجموعة المخزون المحددة", fr: "Groupe de stock sélectionné" },
  { en: "Group inventory summary", ar: "ملخص مخزون المجموعة", fr: "Résumé du stock du groupe" },
  { en: "Total BL", ar: "إجمالي البالات", fr: "Total balles" },
  { en: "Avg Rate / BL", ar: "متوسط السعر / بالة", fr: "Taux moyen / balle" },
  { en: "Sales Value", ar: "قيمة المبيعات", fr: "Valeur des ventes" },
  {
    en: "Column sorting stays within each shop and supplier group.",
    ar: "يبقى ترتيب الأعمدة داخل كل متجر ومجموعة موردين.",
    fr: "Le tri reste dans chaque groupe de magasin et fournisseur.",
  },
  {
    en: "The server did not return the complete selected report.",
    ar: "لم يُرجع الخادم التقرير المحدد كاملاً.",
    fr: "Le serveur n’a pas renvoyé le rapport sélectionné complet.",
  },
  // Column-filter result states and controls on the stock and inventory pages.
  {
    en: "No rows match the column filters",
    ar: "لا توجد صفوف مطابقة لعوامل تصفية الأعمدة",
    fr: "Aucune ligne ne correspond aux filtres de colonnes",
  },
  { en: "Shown", ar: "المعروض", fr: "Affiché" },
  { en: "Expand", ar: "توسيع", fr: "Développer" },
  { en: "Location layout", ar: "تخطيط المواقع", fr: "Disposition des sites" },
  { en: "Grouping", ar: "التجميع", fr: "Regroupement" },
  { en: "Item comparison metric", ar: "مقياس مقارنة الأصناف", fr: "Indicateur de comparaison des articles" },
  { en: "Open details", ar: "فتح التفاصيل", fr: "Ouvrir les détails" },
  { en: "No matching charges", ar: "لا توجد رسوم مطابقة", fr: "Aucun frais correspondant" },
  {
    en: "No matching prepaid charges",
    ar: "لا توجد رسوم مدفوعة مسبقًا مطابقة",
    fr: "Aucun frais prépayé correspondant",
  },
  {
    en: "No charges match the column filters.",
    ar: "لا توجد رسوم تطابق عوامل تصفية الأعمدة.",
    fr: "Aucun frais ne correspond aux filtres de colonnes.",
  },
  {
    en: "No proformas match the column filters",
    ar: "لا توجد فواتير مبدئية تطابق عوامل تصفية الأعمدة",
    fr: "Aucune facture proforma ne correspond aux filtres de colonnes",
  },
  {
    en: "All lines are visible while editing.",
    ar: "تظهر جميع الأسطر أثناء التعديل.",
    fr: "Toutes les lignes restent visibles pendant la modification.",
  },
  { en: "Offload date", ar: "تاريخ التفريغ", fr: "Date de déchargement" },
];

const byEnglish = new Map(erpColumnFilterTranslations.map((entry) => [entry.en, entry]));
// Text already shown in Arabic or French must find its way back when the language changes.
const byAnyLanguage = new Map(
  erpColumnFilterTranslations.flatMap((entry) => [entry.en, entry.ar, entry.fr].map((text) => [text, entry] as const))
);

export function isErpColumnFilterText(value: string): boolean {
  return byEnglish.has(value);
}

/** Answers only for this catalog's own phrases, so later catalogs still see every other text. */
export function translateErpColumnFilterText(value: string, language: ApplicationLanguage): string | null {
  return byAnyLanguage.get(value)?.[language] ?? null;
}
