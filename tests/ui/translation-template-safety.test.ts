/**
 * Dictionary templates are compiled from source code ("${qty} ${uom} of
 * ${name}"). Ones with almost no fixed text matched unrelated sentences and
 * corrupted them, and some translations still held raw ${...} source. These
 * are the cases the 2026-12-09 audit found on real screens.
 */
import { describe, expect, it } from "vitest";
import { translateApprovedInterfaceText } from "../../client/src/components/ApplicationInterfaceTranslatorHelpers";
import {
  isSpecificTranslationTemplate,
  isUsableTranslationEntry,
} from "../../client/src/i18n/translationTemplateSafety";

describe("translation template safety rule", () => {
  it("rejects templates whose fixed text is separators or one short word", () => {
    expect(isSpecificTranslationTemplate("${row.name} (${row.account_type})")).toBe(false);
    expect(isSpecificTranslationTemplate("${formatNumber(quantity, 0)} ${stockItem.uom} of ${stockItem.name}")).toBe(
      false
    );
    expect(isSpecificTranslationTemplate("Container ${x}")).toBe(false);
    expect(isSpecificTranslationTemplate("${label} saved")).toBe(false);
    expect(
      isSpecificTranslationTemplate('${res.imported} barcodes added${res.skipped ? `, ${res.skipped}` : ""}')
    ).toBe(false);
    expect(isSpecificTranslationTemplate("${count} items imported successfully")).toBe(true);
  });

  it("drops entries whose translation still contains source code", () => {
    expect(
      isUsableTranslationEntry("Sales report export failed: ${response.status}", ["فشل: ${response.status}", "x"])
    ).toBe(false);
    expect(isUsableTranslationEntry("Print Receipt", ["طباعة الإيصال", "Imprimer le reçu"])).toBe(true);
  });
});

describe("interface translator output", () => {
  const unchangedOrClean = (source: string, language: "ar" | "fr") => {
    const output = translateApprovedInterfaceText(source, language);
    if (output !== null) expect(output).not.toContain("${");
    return output;
  };

  it("does not rewrite sentences that merely contain 'of'", () => {
    for (const source of [
      "Additional point of sale tools",
      "Hide sections without losing the rest of the dashboard.",
      "all of them",
    ]) {
      for (const language of ["ar", "fr"] as const) {
        const output = unchangedOrClean(source, language);
        expect(output === null || !/\S(of|des)\S|of of/.test(output)).toBe(true);
      }
    }
  });

  it("does not treat names with brackets or slashes as translated text", () => {
    for (const source of ["Mary Phiri (Tenant)", "Mixed Rags (Grade B)", "T-Shirts/Polo"]) {
      expect(translateApprovedInterfaceText(source, "ar")).toBeNull();
      expect(translateApprovedInterfaceText(source, "fr")).toBeNull();
    }
  });

  it("never shows a catalog translation that still contains source code", () => {
    for (const source of ["Sales report export failed: 500", "12 barcodes added"]) {
      for (const language of ["ar", "fr"] as const) {
        const output = translateApprovedInterfaceText(source, language);
        expect(output ?? "").not.toMatch(/\$\{(?!\d+\})/);
      }
    }
  });

  it("does not half-translate free text through one-word prefixes and suffixes", () => {
    expect(unchangedOrClean("Container MSKU1234567 arrived at port", "ar")).toBeNull();
    expect(unchangedOrClean("Category target allocation saved", "ar")).not.toBe("Category target allocationانقذ");
  });
});
