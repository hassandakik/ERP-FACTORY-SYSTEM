#!/usr/bin/env node
/**
 * audit-i18n-coverage.mjs
 *
 * `npm run audit:i18n-coverage`. Every screen works in English, Arabic and French. This fails when:
 *
 *   1. a key in client/src/i18n/catalog has no Arabic or French, or its translation is empty, lost a
 *      {placeholder}, holds source code, or repeats the English;
 *   2. client source shows English that is not translated: it is neither a catalog key nor, for
 *      labels kept in data (navigation titles), in a dictionary the interface translator reads.
 *
 * Both are zero rules with no baseline, so a new page cannot be merged half translated. Words that
 * are the same in another language ("Date" in French, "Excel") are listed in
 * scripts/i18n-same-in-translation.json; text that must stay as written is listed there with a reason.
 *
 * Usage:
 *   node scripts/audit-i18n-coverage.mjs
 *   node scripts/audit-i18n-coverage.mjs --root <dir>    # another checkout or a test fixture
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { collectCatalogEntries } from "./lib/i18n-catalog-entries.mjs";
import { findInterfaceText } from "./lib/i18n-interface-text.mjs";

const LANGUAGES = { ar: "Arabic", fr: "French" };
const PLURAL = /_(?:zero|one|two|few|many|other)$/;
const ARABIC = /[\u0600-\u06ff]/;
const placeholders = (text) => new Set([...text.matchAll(/\{([A-Za-z_]\w*)\}/g)].map((match) => match[1]));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function placeholderProblem(key, english, translated) {
  const expected = placeholders(english);
  const kept = placeholders(translated);
  const lost = [...expected].filter((name) => !kept.has(name));
  // "One container" may drop the number, so singular and dual forms only have to keep the rest.
  const mayDrop = /_(?:zero|one|two)$/.test(key) ? 1 : 0;
  if (lost.length > mayDrop) return `lost {${lost.join("}, {")}}`;
  const invented = [...kept].filter((name) => !expected.has(name));
  return invented.length ? `uses {${invented.join("}, {")}}, which the English does not have` : null;
}

function translationProblem({ key, english, translated, language, same }) {
  if (translated === undefined) return "is missing";
  if (!translated.trim()) return "is empty";
  if (/\$\{\w+[.(?[]|\{\{|\bundefined\b|\[object /.test(translated)) return "contains source code";
  const placeholder = placeholderProblem(key, english, translated);
  if (placeholder) return placeholder;
  const worded = /[A-Za-z]{3}/.test(english.replace(/\{\w+\}/g, ""));
  const untranslated = language === "ar" ? !ARABIC.test(translated) : translated.trim() === english.trim();
  return worded && untranslated && !same.has(english.trim()) ? "is still English" : null;
}

/** Problems in the keyed catalogs, one readable line each. */
export function catalogProblems(catalogDirectory, sameInTranslation) {
  const problems = [];
  for (const file of fs.readdirSync(catalogDirectory).filter((name) => name.endsWith(".en.json"))) {
    const english = readJson(path.join(catalogDirectory, file));
    const known = new Set(Object.keys(english).map((key) => key.replace(PLURAL, "")));
    for (const [language, label] of Object.entries(LANGUAGES)) {
      const translatedFile = path.join(catalogDirectory, file.replace(/\.en\.json$/, `.${language}.json`));
      const translations = fs.existsSync(translatedFile) ? readJson(translatedFile) : {};
      const same = new Set(sameInTranslation[language]);
      for (const [key, text] of Object.entries(english)) {
        const problem = translationProblem({ key, english: text, translated: translations[key], language, same });
        if (problem) problems.push(`${key}: ${label} ${problem} ("${text}")`);
      }
      for (const key of Object.keys(translations)) {
        if (!known.has(key.replace(PLURAL, ""))) problems.push(`${key}: ${label} exists but the English key does not`);
      }
    }
  }
  return problems;
}

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return ["i18n", "__tests__", "node_modules"].includes(entry.name) ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.(?:test|spec|stories)\.tsx?$|\.d\.ts$/.test(entry.name) ? [full] : [];
  });
}

/** English-only text in client source, one readable line each. */
export function sourceProblems(client, { dictionary, keepAsWritten }) {
  const problems = [];
  for (const file of sourceFiles(client)) {
    const relative = path.relative(client, file).split(path.sep).join("/");
    const kept = new Set(keepAsWritten[relative]?.texts);
    for (const { line, text, inData, place } of findInterfaceText(fs.readFileSync(file, "utf8"), file)) {
      if ((inData && dictionary.has(text)) || kept.has(text)) continue;
      problems.push(`client/src/${relative}:${line}: "${text}" (${place})`);
    }
  }
  return problems;
}

function main() {
  const rootIndex = process.argv.indexOf("--root");
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const root = rootIndex > 0 ? path.resolve(process.argv[rootIndex + 1]) : here;
  const client = path.join(root, "client/src");
  const config = readJson(path.join(root, "scripts/i18n-same-in-translation.json"));
  const dictionary = new Set(collectCatalogEntries(path.join(client, "i18n")).map((entry) => entry.en.trim()));
  const catalog = catalogProblems(path.join(client, "i18n/catalog"), config);
  const source = sourceProblems(client, { dictionary, keepAsWritten: config.keepAsWritten });

  if (catalog.length) {
    console.error(`${catalog.length} translation(s) are missing or broken:\n  ${catalog.join("\n  ")}`);
    console.error("Add the Arabic and French to client/src/i18n/catalog/<module>.ar.json and .fr.json.\n");
  }
  if (source.length) {
    console.error(`${source.length} text(s) are written in English only:\n  ${source.join("\n  ")}`);
    console.error("Use t() from useModuleTranslation with a catalog key. See docs/engineering/translations.md.");
  }
  if (catalog.length || source.length) process.exit(1);
  console.log("Translation coverage: every catalog key has Arabic and French, and no screen text is English only.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
