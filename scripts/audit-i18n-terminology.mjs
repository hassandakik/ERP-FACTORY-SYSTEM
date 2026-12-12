#!/usr/bin/env node
/**
 * audit-i18n-terminology.mjs
 *
 * One English source, one Arabic and one French translation. The client keeps
 * its translations in many catalogs; when two catalogs translate the same
 * English text differently, which one a user sees depends on catalog order
 * ("Credit Note" showed as "note", "Draft" as "projects"). The glossary,
 * client/src/i18n/glossary/terminology.json, fixes the term for every English
 * source that has ever had more than one translation:
 *
 *   terms       English -> { ar, fr }: every catalog entry for that English must
 *               use exactly these words.
 *   exceptions  English -> reason: sources that legitimately keep different
 *               translations (each catalog is used in one context only).
 *
 * The audit fails when a catalog entry differs from its glossary term, or when
 * an English source has conflicting translations and is in neither list. Fix a
 * failure by adding the term to the glossary (pick the word used in accounting
 * screens) and run with --write, which rewrites every catalog entry to the
 * glossary term.
 *
 * Usage:
 *   node scripts/audit-i18n-terminology.mjs            # check
 *   node scripts/audit-i18n-terminology.mjs --write    # apply glossary terms to the catalogs
 *   node scripts/audit-i18n-terminology.mjs --dir <i18n dir> --glossary <file>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { collectCatalogEntries } from "./lib/i18n-catalog-entries.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_I18N_DIRECTORY = path.join(projectRoot, "client/src/i18n");
export const DEFAULT_GLOSSARY_PATH = path.join(DEFAULT_I18N_DIRECTORY, "glossary/terminology.json");
const LANGUAGES = ["ar", "fr"];

export function readGlossary(file = DEFAULT_GLOSSARY_PATH) {
  const glossary = JSON.parse(fs.readFileSync(file, "utf8"));
  return { terms: glossary.terms ?? {}, exceptions: glossary.exceptions ?? {} };
}

function groupByEnglish(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const english = entry.en.trim();
    if (!groups.has(english)) groups.set(english, []);
    groups.get(english).push(entry);
  }
  return groups;
}

/**
 * Returns { deviations, unresolved }: catalog entries that differ from their
 * glossary term, and English sources with conflicting translations that the
 * glossary does not settle.
 */
export function findTerminologyProblems({ entries, glossary }) {
  const deviations = [];
  const unresolved = [];
  for (const [english, group] of groupByEnglish(entries)) {
    if (Object.prototype.hasOwnProperty.call(glossary.exceptions, english)) continue;
    const term = glossary.terms[english];
    if (term) {
      for (const entry of group) {
        for (const language of LANGUAGES) {
          if (entry[language].text.trim() !== term[language]) {
            deviations.push({ english, language, source: entry.source, actual: entry[language].text, expected: term[language] });
          }
        }
      }
      continue;
    }
    const variants = Object.fromEntries(
      LANGUAGES.map((language) => [language, [...new Set(group.map((entry) => entry[language].text.trim()))]]),
    );
    if (LANGUAGES.some((language) => variants[language].length > 1)) {
      unresolved.push({ english, ...variants, sources: [...new Set(group.map((entry) => entry.source))] });
    }
  }
  return { deviations, unresolved };
}

/** Rewrites every catalog entry that differs from its glossary term. Returns the number of values changed. */
export function applyGlossary({ directory, entries, glossary }) {
  const tsEdits = new Map();
  const jsonEdits = new Map();
  let changed = 0;
  for (const entry of entries) {
    const term = glossary.terms[entry.en.trim()];
    if (!term) continue;
    for (const language of LANGUAGES) {
      const value = entry[language];
      if (value.text.trim() === term[language]) continue;
      const leading = value.text.match(/^\s*/)[0];
      const trailing = value.text.match(/\s*$/)[0];
      const replacement = `${leading}${term[language]}${trailing}`;
      if (!value.location) throw new Error(`Cannot rewrite a computed ${language} value for "${entry.en}" in ${entry.source}.`);
      const { file } = value.location;
      if (value.location.kind === "ts") {
        if (!tsEdits.has(file)) tsEdits.set(file, []);
        tsEdits.get(file).push({ ...value.location, replacement });
      } else {
        if (!jsonEdits.has(file)) jsonEdits.set(file, []);
        jsonEdits.get(file).push({ path: value.location.path, replacement });
      }
      changed += 1;
    }
  }
  for (const [file, edits] of tsEdits) {
    const absolute = path.join(directory, file);
    let source = fs.readFileSync(absolute, "utf8");
    for (const edit of edits.sort((left, right) => right.start - left.start)) {
      source = source.slice(0, edit.start) + JSON.stringify(edit.replacement) + source.slice(edit.end);
    }
    fs.writeFileSync(absolute, source);
  }
  for (const [file, edits] of jsonEdits) {
    const absolute = path.join(directory, file);
    const data = JSON.parse(fs.readFileSync(absolute, "utf8"));
    for (const edit of edits) {
      let node = data;
      for (const key of edit.path.slice(0, -1)) node = node[key];
      node[edit.path.at(-1)] = edit.replacement;
    }
    fs.writeFileSync(absolute, `${JSON.stringify(data, null, 2)}\n`);
  }
  return changed;
}

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : null;
}

function main() {
  const directory = path.resolve(argumentValue("--dir") ?? DEFAULT_I18N_DIRECTORY);
  const glossaryPath = path.resolve(argumentValue("--glossary") ?? DEFAULT_GLOSSARY_PATH);
  const glossary = readGlossary(glossaryPath);
  if (process.argv.includes("--write")) {
    const changed = applyGlossary({ directory, entries: collectCatalogEntries(directory), glossary });
    console.log(`Applied glossary terms: ${changed} catalog values rewritten.`);
  }
  const entries = collectCatalogEntries(directory);
  const { deviations, unresolved } = findTerminologyProblems({ entries, glossary });
  console.log(
    `I18n terminology: ${entries.length} catalog entries, ${Object.keys(glossary.terms).length} glossary terms, ` +
      `${Object.keys(glossary.exceptions).length} reviewed exceptions.`,
  );
  if (deviations.length === 0 && unresolved.length === 0) return;
  for (const deviation of deviations.slice(0, 50)) {
    console.error(
      `- ${deviation.source}: "${deviation.english}" ${deviation.language} is "${deviation.actual}", glossary term is "${deviation.expected}".`,
    );
  }
  for (const conflict of unresolved.slice(0, 50)) {
    console.error(
      `- "${conflict.english}" has conflicting translations (ar: ${conflict.ar.join(" | ")}; fr: ${conflict.fr.join(" | ")}) in ${conflict.sources.join(", ")}.`,
    );
  }
  console.error(
    `${deviations.length} entries differ from the glossary and ${unresolved.length} English sources have unsettled conflicts. ` +
      "Add each source to client/src/i18n/glossary/terminology.json (terms, or exceptions with a reason) and run with --write.",
  );
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
