import { describe, expect, it } from "vitest";
import { isMainCatchUpText, mainCatchUpTranslations, translateMainCatchUpText } from "./mainCatchUpTranslations";

describe("Main catch-up translations", () => {
  it("provides unique English keys with Arabic and French text for every entry", () => {
    const english = mainCatchUpTranslations.map((entry) => entry.en);
    expect(new Set(english).size).toBe(english.length);
    for (const entry of mainCatchUpTranslations) {
      expect(entry.en.trim()).toBe(entry.en);
      expect(entry.ar.trim()).not.toBe("");
      expect(entry.fr.trim()).not.toBe("");
      expect(entry.ar).not.toBe(entry.en);
    }
  });

  it("keeps template placeholders aligned across languages", () => {
    for (const entry of mainCatchUpTranslations) {
      const placeholders = entry.en.split("${").length - 1;
      for (const text of [entry.ar, entry.fr]) {
        expect(text).not.toContain("${");
        for (let index = 0; index < placeholders; index += 1) expect(text).toContain(`{{${index}}}`);
        expect(text).not.toContain(`{{${placeholders}}}`);
      }
    }
  });

  it("translates exact interface text while preserving surrounding whitespace", () => {
    expect(isMainCatchUpText("Upload file")).toBe(true);
    expect(translateMainCatchUpText("Upload file", "ar")).toBe("رفع ملف");
    expect(translateMainCatchUpText("  Upload file ", "fr")).toBe("  Téléverser un fichier ");
    expect(translateMainCatchUpText("Upload file", "en")).toBe("Upload file");
    expect(translateMainCatchUpText("Not a catalogued phrase", "fr")).toBeNull();
  });

  it("translates rendered template messages with their captured values", () => {
    expect(isMainCatchUpText("Barcode image missing for BJR-123")).toBe(true);
    expect(translateMainCatchUpText("Barcode image missing for BJR-123", "fr")).toContain("BJR-123");
    expect(translateMainCatchUpText("Barcode image missing for BJR-123", "ar")).toContain("BJR-123");
  });
});
