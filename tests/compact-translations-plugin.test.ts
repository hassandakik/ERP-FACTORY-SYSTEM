import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compactTranslationModule } from "../build/viteCompactTranslationsPlugin";

const DATA = path.resolve(import.meta.dirname, "../client/src/i18n/data");

async function load(code: string): Promise<unknown> {
  const loaded = (await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}`)) as {
    default: unknown;
  };
  return loaded.default;
}

describe("compact translations", () => {
  it.each(readdirSync(DATA).filter((file) => file.endsWith(".json")))(
    "%s gives back every phrase unchanged and in order",
    async (file) => {
      const json = readFileSync(path.join(DATA, file), "utf8");
      const code = compactTranslationModule(json);
      // The backend messages carry an extra flag on some entries, so they ship as they are.
      if (file === "backendMessagesPhase7Translations.json") {
        expect(code).toBeNull();
        return;
      }
      if (code === null) throw new Error(`${file} was not compacted`);
      expect(await load(code)).toEqual(JSON.parse(json));
      expect(Buffer.byteLength(code)).toBeLessThan(Buffer.byteLength(JSON.stringify(JSON.parse(json))));
    }
  );

  it("leaves a list alone when an entry is not exactly the three texts", () => {
    const entry = { en: "Save", ar: "حفظ", fr: "Enregistrer" };
    expect(compactTranslationModule(JSON.stringify([entry, { ...entry, note: "x" }]))).toBeNull();
    expect(compactTranslationModule(JSON.stringify([{ en: "Save", ar: "حفظ" }]))).toBeNull();
    expect(compactTranslationModule(JSON.stringify({ first: [entry], other: 3 }))).toBeNull();
    expect(compactTranslationModule(JSON.stringify([{ ...entry, en: "Save\nnow" }]))).toBeNull();
    expect(compactTranslationModule("3")).toBeNull();
  });
});
