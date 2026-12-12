import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { applyGlossary, findTerminologyProblems, readGlossary } from "../scripts/audit-i18n-terminology.mjs";
import { collectCatalogEntries } from "../scripts/lib/i18n-catalog-entries.mjs";

const temporaryDirectories: string[] = [];

function catalogDirectory(files: Record<string, string>): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-terminology-"));
  temporaryDirectories.push(directory);
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), content);
  }
  return directory;
}

const conflictingCatalogs = {
  "accountingTranslations.ts": 'export const entries = [{ en: "Credit Note", ar: "إشعار دائن", fr: "Avoir" }];\n',
  "data/generatedTranslations.json": `${JSON.stringify([{ en: "Credit Note", ar: "ملاحظة", fr: "Note de crédit" }], null, 2)}\n`,
};

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe("i18n terminology glossary", () => {
  it("gives every English source in the client catalogs a single Arabic and French translation", () => {
    const { deviations, unresolved } = findTerminologyProblems({
      entries: collectCatalogEntries(path.resolve("client/src/i18n")),
      glossary: readGlossary(),
    });
    expect(deviations).toEqual([]);
    expect(unresolved).toEqual([]);
  });

  it("explains every reviewed exception", () => {
    for (const reason of Object.values(readGlossary().exceptions)) expect(String(reason).length).toBeGreaterThan(40);
  });

  it("fails when a catalog adds a second translation for the same English text", () => {
    const directory = catalogDirectory(conflictingCatalogs);
    const { unresolved } = findTerminologyProblems({
      entries: collectCatalogEntries(directory),
      glossary: { terms: {}, exceptions: {} },
    });
    expect(unresolved).toEqual([
      {
        english: "Credit Note",
        ar: ["إشعار دائن", "ملاحظة"],
        fr: ["Avoir", "Note de crédit"],
        sources: ["accountingTranslations.ts", path.join("data", "generatedTranslations.json")],
      },
    ]);
  });

  it("reports catalog entries that differ from the glossary term and rewrites them to it", () => {
    const directory = catalogDirectory(conflictingCatalogs);
    const glossary = { terms: { "Credit Note": { ar: "إشعار دائن", fr: "Avoir" } }, exceptions: {} };

    const before = findTerminologyProblems({ entries: collectCatalogEntries(directory), glossary });
    expect(before.unresolved).toEqual([]);
    expect(
      before.deviations.map((deviation: { language: string; actual: string }) => [deviation.language, deviation.actual])
    ).toEqual([
      ["ar", "ملاحظة"],
      ["fr", "Note de crédit"],
    ]);

    expect(applyGlossary({ directory, entries: collectCatalogEntries(directory), glossary })).toBe(2);
    const after = collectCatalogEntries(directory);
    expect(
      after.map((entry: { ar: { text: string }; fr: { text: string } }) => [entry.ar.text, entry.fr.text])
    ).toEqual([
      ["إشعار دائن", "Avoir"],
      ["إشعار دائن", "Avoir"],
    ]);
    expect(findTerminologyProblems({ entries: after, glossary })).toEqual({ deviations: [], unresolved: [] });
  });

  it("accepts a conflict listed as a reviewed exception", () => {
    const directory = catalogDirectory(conflictingCatalogs);
    const glossary = { terms: {}, exceptions: { "Credit Note": "Fixture: each catalog is used on one screen only." } };
    expect(findTerminologyProblems({ entries: collectCatalogEntries(directory), glossary })).toEqual({
      deviations: [],
      unresolved: [],
    });
  });
});
