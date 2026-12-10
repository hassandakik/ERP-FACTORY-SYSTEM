import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

const copy = {
  en: {
    title: "Explain calculation",
    description: "Evidence from the displayed report. Differences are investigation leads, not automatic corrections.",
    assets: "What We Have",
    liabilities: "What We Owe",
    equity: "Signed equity included",
    result: "Reported Net Position",
    formulaDifference: "Difference from formula",
    assetsDifference: "Assets not explained by displayed lines",
    liabilitiesDifference: "Liabilities not explained by displayed lines",
    unknown: "Not reported",
    provisional: "Currency amounts are provisional.",
    categories: "Reported categories",
  },
  fr: {
    title: "Expliquer le calcul",
    description: "Éléments du rapport affiché. Les écarts sont à examiner, sans correction automatique.",
    assets: "Ce que nous avons",
    liabilities: "Ce que nous devons",
    equity: "Capitaux propres signés inclus",
    result: "Position nette déclarée",
    formulaDifference: "Écart avec la formule",
    assetsDifference: "Actifs non expliqués par les lignes affichées",
    liabilitiesDifference: "Passifs non expliqués par les lignes affichées",
    unknown: "Non indiqué",
    provisional: "Les montants en devises sont provisoires.",
    categories: "Catégories du rapport",
  },
  ar: {
    title: "شرح طريقة الحساب",
    description: "بيانات من التقرير المعروض. الفروقات مؤشرات للتحقيق وليست تصحيحات تلقائية.",
    assets: "ما لنا",
    liabilities: "ما علينا",
    equity: "حقوق الملكية الموقّعة المشمولة",
    result: "صافي المركز المالي المعروض",
    formulaDifference: "الفرق عن المعادلة",
    assetsDifference: "أصول لا تفسرها البنود المعروضة",
    liabilitiesDifference: "التزامات لا تفسرها البنود المعروضة",
    unknown: "غير مذكور",
    provisional: "مبالغ العملات مؤقتة.",
    categories: "فئات التقرير",
  },
};

export const getNetPositionEvidenceCopy = (language: ApplicationLanguage) => copy[language];
