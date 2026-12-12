/**
 * Every dictionary entry, translated to Arabic through the real interface
 * translator, either stays as it was or contains Arabic. The 2026-12-09 audit
 * found 157 entries whose Arabic was garbage with no Arabic in it ("Batch:" ->
 * "!", "da ? 1 : db" -> "♪ ♪"); the translator now refuses such output.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { translateApprovedInterfaceText } from "../../client/src/components/ApplicationInterfaceTranslatorHelpers";

type Entry = { en: string };

function* entries(value: unknown): Generator<Entry> {
  if (Array.isArray(value)) for (const item of value) yield* entries(item);
  else if (value && typeof value === "object") {
    if (typeof (value as Entry).en === "string") yield value as Entry;
    else for (const item of Object.values(value)) yield* entries(item);
  }
}

function catalogFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return catalogFiles(full);
    return full.endsWith(".json") ? [full] : [];
  });
}

it("never returns an Arabic translation without Arabic letters", () => {
  const broken: string[] = [];
  let checked = 0;
  for (const file of catalogFiles(path.resolve(__dirname, "../../client/src/i18n"))) {
    for (const entry of entries(JSON.parse(readFileSync(file, "utf8")))) {
      if (entry.en.includes("${")) continue;
      checked += 1;
      const output = translateApprovedInterfaceText(entry.en, "ar");
      if (output !== null && output !== entry.en && !/[؀-ۿ]/u.test(output)) {
        broken.push(`${entry.en} -> ${output}`);
      }
    }
  }
  expect(checked).toBeGreaterThan(10_000);
  expect(broken).toEqual([]);
});
