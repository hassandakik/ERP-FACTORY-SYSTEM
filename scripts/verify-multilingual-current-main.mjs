#!/usr/bin/env node
import fs from "node:fs";
import { readModuleFamily } from "./lib/readModuleFamily.mjs";

const failures = [];
// Modules may be split into sibling files under the file-size policy; read them together.
const read = (file) => readModuleFamily(file);
const requireFile = (file) => {
  if (!fs.existsSync(file)) {
    failures.push(`Missing required file: ${file}`);
    return "";
  }
  return read(file);
};

const translator = requireFile("client/src/components/ApplicationInterfaceTranslator.tsx");
const audit = requireFile("scripts/audit-i18n.mjs");
const backendAggregator = requireFile("client/src/i18n/backendMessagesPhase7Translations.ts");
// Each bundle's reviewed entries live in one JSON data file under client/src/i18n/data/.
const dataFileOf = (aggregator) => aggregator.replace(/\/(\w+Translations)\.ts$/, "/data/$1.json");
const readEntries = (file) => {
  const source = requireFile(file);
  if (!source) return [];
  try {
    const entries = JSON.parse(source);
    return Array.isArray(entries) ? entries : [];
  } catch (error) {
    failures.push(`Unreadable translation data file: ${file} (${error.message})`);
    return [];
  }
};
const backendData = "client/src/i18n/data/backendMessagesPhase7Translations.json";
const backendEntries = readEntries(backendData);

const bundles = [
  {
    phase: 4,
    name: "Supplier Partner",
    aggregator: "client/src/i18n/supplierPartnerPhase4Translations.ts",
    translatorImport: "translatePhase4SupplierPartnerText",
    test: "tests/phase4-supplier-partner-translations.test.ts",
    expectedCount: 251,
  },
  {
    phase: 5,
    name: "Properties and Rentals",
    aggregator: "client/src/i18n/propertiesRentalsPhase5Translations.ts",
    translatorImport: "translatePhase5PropertiesRentalsText",
    test: "tests/phase5-properties-rentals-translations.test.ts",
    expectedCount: 186,
  },
  {
    phase: 6,
    name: "Reports and Exports",
    aggregator: "client/src/i18n/reportsExportsPhase6Translations.ts",
    translatorImport: "translatePhase6ReportsExportsText",
    test: "tests/phase6-reports-exports-translations.test.ts",
    expectedCount: 262,
  },
  {
    phase: 7,
    name: "Backend Messages",
    aggregator: "client/src/i18n/backendMessagesPhase7Translations.ts",
    translatorImport: "translatePhase7BackendMessageText",
    test: "tests/phase7-backend-messages-translations.test.ts",
    // 697 + the two Phase 9 release-ratchet messages ("Service temporarily
    // unavailable — please retry." and "CSRF token missing or invalid.").
    expectedCount: 702,
  },
];

for (const bundle of bundles) {
  const source = requireFile(bundle.aggregator);
  const test = requireFile(bundle.test);
  const dataFile = dataFileOf(bundle.aggregator);
  if (readEntries(dataFile).length === 0) {
    failures.push(`${bundle.name} data file has no reviewed entries: ${dataFile}`);
  }
  if (!source.includes(`from "./${dataFile.slice(dataFile.indexOf("data/"))}"`)) {
    failures.push(`${bundle.name} aggregator is not wired to ${dataFile}`);
  }

  if (!translator.includes(bundle.translatorImport)) {
    failures.push(`${bundle.name} is not wired into ApplicationInterfaceTranslator`);
  }
  if (!test.includes(`toHaveLength(${bundle.expectedCount})`)) {
    failures.push(`${bundle.name} reviewed-count contract must be ${bundle.expectedCount}`);
  }
}

for (const protectedToken of [
  '"[data-business-value]"',
  '"[data-stock-name]"',
  '"[data-stock-group]"',
  '"[data-account-name]"',
  '"[data-article-code]"',
  '"[data-container-number]"',
  '"[data-voucher-number]"',
  '"[data-property-name]"',
  '"[data-unit-name]"',
  '"[data-tenant-name]"',
  '"[data-contract-reference]"',
]) {
  if (!translator.includes(protectedToken)) {
    failures.push(`Stored business-value translation exclusion missing: ${protectedToken}`);
  }
}

for (const token of [
  'import backendMessagesPhase7TranslationData from "./data/backendMessagesPhase7Translations.json"',
  "backendMessagesPhase7TranslationData as readonly Phase7BackendMessagesEntry[]",
  "MAX_NESTED_CAPTURE_DEPTH",
  "translateCapturedValue",
  "translateNormalizedValue",
  'staticText.includes("→")',
]) {
  if (!backendAggregator.includes(token)) {
    failures.push(`Backend nested-message reconciliation missing: ${token}`);
  }
}

const isReviewedEntry = (entry) =>
  entry && ["en", "ar", "fr"].every((language) => typeof entry[language] === "string" && entry[language].trim() !== "");
if (backendEntries.length === 0 || !backendEntries.every(isReviewedEntry)) {
  failures.push("Backend Messages data file does not hold a reviewed en/ar/fr translation bundle");
}

for (const [language, value] of [
  ["en", "start"],
  ["fr", "début"],
  ["en", "today"],
  ["fr", "aujourd’hui"],
  ["en", "(full history)"],
  ["fr", "(historique complet)"],
  ["en", "(${skipped.length} skipped)"],
  ["fr", "({0} ignorée(s))"],
]) {
  if (!backendEntries.some((entry) => entry?.[language] === value)) {
    failures.push(`Backend fragment translation missing: ${language}: ${JSON.stringify(value)}`);
  }
}

for (const auditPart of [
  '"client/src/i18n/data/reportsExportsPhase6Translations.json"',
  '"client/src/i18n/data/backendMessagesPhase7Translations.json"',
]) {
  if (!audit.includes(auditPart)) {
    failures.push(`Multilingual audit coverage list is missing: ${auditPart}`);
  }
}

const backendTest = requireFile("tests/phase7-backend-messages-translations.test.ts");
for (const token of [
  "(début → aujourd’hui)",
  "(1 ignorée(s))",
  "(السجل الكامل)",
  "Factory fxRateToUsd for AUD must be numeric.",
]) {
  if (!backendTest.includes(token)) {
    failures.push(`Nested backend translation contract missing: ${token}`);
  }
}

if (failures.length > 0) {
  console.error("Multilingual Phases 4–7 current-main reconciliation failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      phases: bundles.map((bundle) => bundle.phase),
      status: "reconciled-on-current-main",
      languages: ["en", "ar", "fr"],
      reviewedEntries: bundles.reduce((total, bundle) => total + bundle.expectedCount, 0),
      storedBusinessValuesProtected: true,
      sqlRequired: false,
    },
    null,
    2
  )
);
