/**
 * Seeds Arabic and French for new keys in a module catalog from today's
 * reviewed dictionaries (the same lookup the DOM translator uses at runtime).
 *
 *   node_modules/.bin/tsx scripts/codemods/i18n-seed-translations.mts <module>
 *
 * A key is left unseeded (so it shows English and the DOM translator keeps
 * handling it exactly as before) when:
 *   - no dictionary knows the text, or it returns the text unchanged;
 *   - the only source is the machine-generated Phase 3 completion inventory
 *     (audit F-03: unreviewed; it needs a native review before it is keyed);
 *   - the result loses a {placeholder}, still contains source code, or an
 *     Arabic result has no Arabic letters.
 */
import fs from "node:fs";
import path from "node:path";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { translateApprovedInterfaceText } from "@/components/ApplicationInterfaceTranslatorHelpers";
import { installSackCatalog } from "@/i18n/retailSackTranslations";
import { createPhase3TemplateTranslator } from "@/i18n/phase3TemplateTranslationRuntime";
import type { Phase3SharedUiEntry } from "@/i18n/sharedUiPhase3TranslationTypes";
import phase3Data from "@/i18n/data/phase3RemainingTranslations.json";

const module = process.argv[2];
if (!module || !/^[a-z][a-z0-9-]*$/.test(module)) {
  console.error("usage: tsx scripts/codemods/i18n-seed-translations.mts <module>");
  process.exit(2);
}

installSackCatalog();
const catalogDir = path.resolve("client/src/i18n/catalog");
const read = (language: string): Record<string, string> => {
  const file = path.join(catalogDir, `${module}.${language}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
};
const write = (language: string, value: Record<string, string>) => {
  const sorted = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(catalogDir, `${module}.${language}.json`), `${JSON.stringify(sorted, null, 2)}\n`);
};

const inventory = phase3Data.completionInventory as readonly Phase3SharedUiEntry[];
const inventoryExact = new Map(inventory.map((entry) => [entry.en, entry]));
const inventoryTemplates = createPhase3TemplateTranslator(inventory);

function fromInventoryOnly(text: string, language: Exclude<ApplicationLanguage, "en">, result: string): boolean {
  const exact = inventoryExact.get(text.trim());
  if (exact) return exact[language] === result.trim();
  const viaTemplate = inventoryTemplates.translate(text, language, (capture) => capture);
  return viaTemplate != null && viaTemplate.trim() === result.trim();
}

const ARABIC = /[؀-ۿ]/;
const english = read("en");
const stats: Record<string, Record<string, number>> = {};

for (const language of ["ar", "fr"] as const) {
  const target = read(language);
  const counts = { seeded: 0, unreviewedOnly: 0, unknown: 0, rejected: 0, existing: 0 };
  for (const [key, text] of Object.entries(english)) {
    if (target[key] !== undefined) {
      counts.existing += 1;
      continue;
    }
    const names = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    const sentinels = names.map((_, index) => String(9_301 + index * 7));
    let sample = text;
    names.forEach((name, index) => (sample = sample.replace(`{${name}}`, sentinels[index])));
    const result = translateApprovedInterfaceText(sample, language);
    if (result == null || result.trim() === sample.trim()) {
      counts.unknown += 1;
      continue;
    }
    if (fromInventoryOnly(sample, language, result)) {
      counts.unreviewedOnly += 1;
      continue;
    }
    let translated = result.trim();
    let ok = !/\$\{|\{\{|\}\}/.test(translated) && (language !== "ar" || ARABIC.test(translated));
    sentinels.forEach((sentinel, index) => {
      if (translated.split(sentinel).length !== 2) ok = false;
      else translated = translated.replace(sentinel, `{${names[index]}}`);
    });
    if (!ok) {
      counts.rejected += 1;
      continue;
    }
    target[key] = translated;
    counts.seeded += 1;
  }
  write(language, target);
  stats[language] = counts;
}
console.log(JSON.stringify({ module, keys: Object.keys(english).length, ...stats }, null, 2));
