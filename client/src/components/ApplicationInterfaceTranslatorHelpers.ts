// Extracted from ./ApplicationInterfaceTranslator.tsx
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { translateApplicationLiteral } from "@/i18n/applicationLiteralTranslations";
import { isFinalCloseoutText, translateFinalCloseoutText } from "@/i18n/finalCloseoutTranslations";
import { translateSharedInterfaceText } from "@/i18n/sharedInterfaceTranslations";
import { translateTabsFiltersText } from "@/i18n/tabsFiltersTranslations";
import { translateVoucherKpiText } from "@/i18n/voucherKpiTranslations";
import { translateAccountingDocumentText } from "@/i18n/accountingDocumentTranslations";
import { isPhase3SharedUiText, translatePhase3SharedUiText } from "@/i18n/sharedUiPhase3Translations";
import {
  isPhase4SupplierPartnerText,
  translatePhase4SupplierPartnerText,
} from "@/i18n/supplierPartnerPhase4Translations";
import {
  isPhase5PropertiesRentalsText,
  translatePhase5PropertiesRentalsText,
} from "@/i18n/propertiesRentalsPhase5Translations";
import { isPhase6ReportsExportsText, translatePhase6ReportsExportsText } from "@/i18n/reportsExportsPhase6Translations";
import {
  isPhase7BackendMessageText,
  translatePhase7BackendMessageText,
} from "@/i18n/backendMessagesPhase7Translations";
import { translateFactoryProductionPlannerText } from "@/i18n/factoryProductionPlannerTranslations";
import { translateFactoryInsuranceText } from "@/i18n/factoryInsuranceTranslations";
import { translateAutomaticPriorityPrintingText } from "@/i18n/automaticPriorityPrintingTranslations";
import {
  isPosItemReplacementText,
  translatePosItemReplacementLiteral,
} from "@/i18n/posItemReplacement.applicationTranslations";
import { isRetailWave1Text, translateRetailWave1Text } from "@/i18n/retailWave1Translations";
import { isRetailWave2Text, translateRetailWave2Text } from "@/i18n/retailWave2Translations";
import { isRetailWave3Text, translateRetailWave3Text } from "@/i18n/retailWave3Translations";
import { isRetailFinancialText, translateRetailFinancialText } from "@/i18n/retailFinancialTranslations";
import { isRetailFashionText, translateRetailFashionText } from "@/i18n/retailFashionTranslations";
import { isWave8ReleaseText, translateWave8ReleaseText } from "@/i18n/wave8ReleaseTranslations";
import { isPayrollUiText, translatePayrollUiText } from "@/i18n/payrollUiTranslations";
import {
  isSupplierProfitReconciliationText,
  translateSupplierProfitReconciliationText,
} from "@/i18n/supplierProfitReconciliationTranslations";
import { isReportBuilderText, translateReportBuilderText } from "@/i18n/reportBuilderTranslations";
import { isMainCatchUpText, translateMainCatchUpText } from "@/i18n/mainCatchUpTranslations";
import { isErpColumnFilterText, translateErpColumnFilterText } from "@/i18n/erpColumnFilterTranslations";
import {
  isIntercompanyContainerTradingText,
  translateIntercompanyContainerTradingText,
} from "@/i18n/intercompanyContainerTradingTranslations";
import { hasLeakedTranslationSource, isBrokenArabicTranslation } from "@/i18n/translationTemplateSafety";

const HARD_EXCLUDED_SELECTOR = [
  "code",
  "pre",
  "[contenteditable=true]",
  "[data-no-translate]",
  "[data-business-value]",
  "[data-business-row]",
  "[data-stock-name]",
  "[data-stock-group]",
  "[data-account-name]",
  "[data-article-code]",
  "[data-account-code]",
  "[data-container-number]",
  "[data-voucher-number]",
  "[data-property-name]",
  "[data-unit-name]",
  "[data-tenant-name]",
  "[data-contract-reference]",
].join(",");

// Table cells and picker options show stored data (account, customer, item
// names). They are never rewritten unless the markup opts in with
// data-i18n-ui, even when the text matches a dictionary entry: "Cash" may be
// an account's name and "No" a boolean value.
const SOFT_EXCLUDED_SELECTOR = [
  "option:not([data-i18n-ui])",
  "[role=option]:not([data-i18n-ui])",
  "td:not([data-i18n-ui])",
  "[role=cell]:not([data-i18n-ui])",
  "[role=gridcell]:not([data-i18n-ui])",
].join(",");

const ELIGIBLE_TEXT_SELECTOR = [
  "button",
  "label",
  "legend",
  "th",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "nav a",
  "[role=button]",
  "[role=menuitem]",
  "[role=tab]",
  "[role=columnheader]",
  "[role=heading]",
  "[data-i18n-ui]",
].join(",");

export interface TranslationMemory {
  source: string;
  applied: string;
}

const textTranslationMemory = new WeakMap<Text, TranslationMemory>();

export function isHardProtected(element: Element): boolean {
  return Boolean(element.closest(HARD_EXCLUDED_SELECTOR));
}

export function isSoftProtected(element: Element): boolean {
  return Boolean(element.closest(SOFT_EXCLUDED_SELECTOR));
}

function isEligibleTextElement(element: Element): boolean {
  return element.matches(ELIGIBLE_TEXT_SELECTOR) || Boolean(element.closest(ELIGIBLE_TEXT_SELECTOR));
}

/** Approved text that may be translated even where visual translation is otherwise off. */
const APPROVED_NON_VISUAL_TEXT: ReadonlyArray<(value: string) => boolean> = [
  isFinalCloseoutText,
  isPhase3SharedUiText,
  isPhase4SupplierPartnerText,
  isPhase5PropertiesRentalsText,
  isPhase6ReportsExportsText,
  isPhase7BackendMessageText,
  isPosItemReplacementText,
  isRetailWave1Text,
  isRetailWave2Text,
  isRetailWave3Text,
  isRetailFinancialText,
  isRetailFashionText,
  isWave8ReleaseText,
  isPayrollUiText,
  isSupplierProfitReconciliationText,
  isReportBuilderText,
  isIntercompanyContainerTradingText,
  isMainCatchUpText,
  isErpColumnFilterText,
];

function isApprovedNonVisualText(value: string): boolean {
  return APPROVED_NON_VISUAL_TEXT.some((isApproved) => isApproved(value));
}

/** Translation catalogs in priority order; the first that knows the text wins. */
const APPROVED_INTERFACE_TRANSLATORS = [
  translateFinalCloseoutText,
  translateErpColumnFilterText,
  translateApplicationLiteral,
  translateRetailWave1Text,
  translateRetailWave2Text,
  translateRetailWave3Text,
  translateRetailFinancialText,
  translateRetailFashionText,
  translateWave8ReleaseText,
  translatePayrollUiText,
  translateSupplierProfitReconciliationText,
  translateReportBuilderText,
  translateIntercompanyContainerTradingText,
  translateMainCatchUpText,
  translateTabsFiltersText,
  translateVoucherKpiText,
  translatePhase7BackendMessageText,
  translatePosItemReplacementLiteral,
  translateFactoryProductionPlannerText,
  translateFactoryInsuranceText,
  translateAutomaticPriorityPrintingText,
  translatePhase6ReportsExportsText,
  translatePhase5PropertiesRentalsText,
  translatePhase4SupplierPartnerText,
  translatePhase3SharedUiText,
  translateSharedInterfaceText,
  translateAccountingDocumentText,
] as const;

export function translateApprovedInterfaceText(value: string, language: ApplicationLanguage): string | null {
  let translated: string | null = null;
  for (const translate of APPROVED_INTERFACE_TRANSLATORS) {
    translated = translate(value, language);
    // A catalog entry that still holds source code, or an Arabic "translation"
    // with no Arabic in it, would show garbage to the user.
    if (
      translated != null &&
      (hasLeakedTranslationSource([translated]) ||
        (language === "ar" && isBrokenArabicTranslation(value, translated)))
    ) {
      translated = null;
      continue;
    }
    if (translated != null) return translated;
  }
  return translated;
}

function getTextMemory(node: Text, currentValue: string): TranslationMemory {
  const existing = textTranslationMemory.get(node);
  if (existing && currentValue === existing.applied) return existing;

  const next = { source: currentValue, applied: currentValue };
  textTranslationMemory.set(node, next);
  return next;
}

/** Put the untranslated source text back (and remember it as applied). */
function restoreSourceText(node: Text, memory: TranslationMemory, currentValue: string) {
  if (currentValue !== memory.source) {
    memory.applied = memory.source;
    node.nodeValue = memory.source;
  }
}

export function translateTextNode(node: Text, language: ApplicationLanguage) {
  const parent = node.parentElement;
  if (!parent || isHardProtected(parent)) return;

  const currentValue = node.nodeValue ?? "";
  const memory = getTextMemory(node, currentValue);
  if (isSoftProtected(parent)) {
    restoreSourceText(node, memory, currentValue);
    return;
  }

  if (!isEligibleTextElement(parent) && !isApprovedNonVisualText(memory.source)) {
    restoreSourceText(node, memory, currentValue);
    return;
  }

  const translated = translateApprovedInterfaceText(memory.source, language);
  if (translated !== null) {
    memory.applied = translated;
    if (translated !== currentValue) node.nodeValue = translated;
    return;
  }

  restoreSourceText(node, memory, currentValue);
}
