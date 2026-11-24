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
import {
  isIntercompanyContainerTradingText,
  translateIntercompanyContainerTradingText,
} from "@/i18n/intercompanyContainerTradingTranslations";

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

const SOFT_EXCLUDED_SELECTOR = [
  "option",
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
  "[role=option]",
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

function isApprovedNonVisualText(value: string): boolean {
  return (
    isFinalCloseoutText(value) ||
    isPhase3SharedUiText(value) ||
    isPhase4SupplierPartnerText(value) ||
    isPhase5PropertiesRentalsText(value) ||
    isPhase6ReportsExportsText(value) ||
    isPhase7BackendMessageText(value) ||
    isPosItemReplacementText(value) ||
    isRetailWave1Text(value) ||
    isRetailWave2Text(value) ||
    isRetailWave3Text(value) ||
    isRetailFinancialText(value) ||
    isRetailFashionText(value) ||
    isWave8ReleaseText(value) ||
    isPayrollUiText(value) ||
    isSupplierProfitReconciliationText(value) ||
    isReportBuilderText(value) ||
    isIntercompanyContainerTradingText(value)
  );
}

export function translateApprovedInterfaceText(value: string, language: ApplicationLanguage): string | null {
  return (
    translateFinalCloseoutText(value, language) ??
    translateApplicationLiteral(value, language) ??
    translateRetailWave1Text(value, language) ??
    translateRetailWave2Text(value, language) ??
    translateRetailWave3Text(value, language) ??
    translateRetailFinancialText(value, language) ??
    translateRetailFashionText(value, language) ??
    translateWave8ReleaseText(value, language) ??
    translatePayrollUiText(value, language) ??
    translateSupplierProfitReconciliationText(value, language) ??
    translateReportBuilderText(value, language) ??
    translateIntercompanyContainerTradingText(value, language) ??
    translateTabsFiltersText(value, language) ??
    translateVoucherKpiText(value, language) ??
    translatePhase7BackendMessageText(value, language) ??
    translatePosItemReplacementLiteral(value, language) ??
    translateFactoryProductionPlannerText(value, language) ??
    translateFactoryInsuranceText(value, language) ??
    translateAutomaticPriorityPrintingText(value, language) ??
    translatePhase6ReportsExportsText(value, language) ??
    translatePhase5PropertiesRentalsText(value, language) ??
    translatePhase4SupplierPartnerText(value, language) ??
    translatePhase3SharedUiText(value, language) ??
    translateSharedInterfaceText(value, language) ??
    translateAccountingDocumentText(value, language)
  );
}

function getTextMemory(node: Text, currentValue: string): TranslationMemory {
  const existing = textTranslationMemory.get(node);
  if (existing && currentValue === existing.applied) return existing;

  const next = { source: currentValue, applied: currentValue };
  textTranslationMemory.set(node, next);
  return next;
}

export function translateTextNode(node: Text, language: ApplicationLanguage) {
  const parent = node.parentElement;
  if (!parent || isHardProtected(parent)) return;

  const currentValue = node.nodeValue ?? "";
  const memory = getTextMemory(node, currentValue);
  const approved = isApprovedNonVisualText(memory.source);
  if (isSoftProtected(parent) && !approved) return;

  if (!isEligibleTextElement(parent) && !approved) {
    if (currentValue !== memory.source) {
      memory.applied = memory.source;
      node.nodeValue = memory.source;
    }
    return;
  }

  const translated = translateApprovedInterfaceText(memory.source, language);
  if (translated !== null) {
    memory.applied = translated;
    if (translated !== currentValue) node.nodeValue = translated;
    return;
  }

  if (currentValue !== memory.source) {
    memory.applied = memory.source;
    node.nodeValue = memory.source;
  }
}
