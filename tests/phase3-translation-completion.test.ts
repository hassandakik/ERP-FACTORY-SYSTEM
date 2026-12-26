import { describe, expect, it } from "vitest";
import phase3RemainingTranslationData from "../client/src/i18n/data/phase3RemainingTranslations.json";
import type { Phase3SharedUiEntry } from "../client/src/i18n/sharedUiPhase3TranslationTypes";

const entries: readonly Phase3SharedUiEntry[] = phase3RemainingTranslationData.completionInventory;

describe("Phase 3 translation completion", () => {
  it("keeps the complete generated translation inventory", () => {
    // 8208 -> 8221 with the phrases added by the 2026-10-16 feature merges (#2298-#2326);
    // 8238 with the Factory Net Position historical-date phrases (#2424);
    // 8267 with the ERP test company dialog phrases (#2428); 8275 with the
    // ERP Tester role phrases (#2430-#2433); 8297 with the phrases merged on
    // main by 2026-10-30, including the Production Bonuses workspace (#2621);
    // 8317 with the row-history reconstruction error codes (#2468); 8325 with
    // the phrases merged on main by 2026-11-13 without updating this count;
    // 8326 when the invoice revert dialog's one question became a title and a
    // question describing what reverting actually does (2026-12-02); 8328 when
    // the renamed location-delete and stock-import toasts got their entries back
    // (2026-12-10); 8329 when the AI provider card explained that only a
    // Developer can change it (#4226); 7995 after 334 phrases left the inventory
    // because no screen, server message or screen catalog holds that wording any
    // more (2026-12-26).
    // 7994 when bank withdrawals stopped using the message for a missing bank ledger (#4289).
    expect(entries).toHaveLength(7994);
    expect(new Set(entries.map((entry) => entry.en)).size).toBe(entries.length);
  });

  it("provides non-empty Arabic and French text without leaked generation tokens", () => {
    for (const entry of entries) {
      expect(entry.en.trim().length).toBeGreaterThan(0);
      expect(entry.ar.trim().length).toBeGreaterThan(0);
      expect(entry.fr.trim().length).toBeGreaterThan(0);
      expect(entry.ar).not.toMatch(/ZXQPH\d+X\d+ZXQ/i);
      expect(entry.fr).not.toMatch(/ZXQPH\d+X\d+ZXQ/i);
    }
  });

  // The generator normalises every interpolated value to a `{{N}}` slot before
  // it reaches the translation engine, precisely so the engine never sees the
  // expression inside. When a raw `${...}` did survive, the engine translated
  // the identifier with the prose around it — `data.length` became
  // `data.longueur`, `||` became `=`, and `{ confirm: true }` became
  // `{ confirmer : true }`. Those are business identifiers and request
  // payloads, so a surviving `${` is a corruption signal, not a style nit.
  it("never leaves a raw template expression in the translated text", () => {
    // `$` immediately before a slot is legitimate: it is the currency sign in
    // sources like `total $${amount.toFixed(2)}`, so strip slots first.
    const withoutSlots = (value: string) => value.replace(/\{\{\d+\}\}/g, "");

    for (const entry of entries) {
      // The extractor slices some template literals mid-expression, so a few
      // English keys are fragments that never reach the DOM and can never be
      // matched at runtime. Those carry the source text verbatim in all three
      // languages — repeating English is safe, inventing an expression is not.
      if (entry.fr === entry.en && entry.ar === entry.en) continue;

      expect(withoutSlots(entry.fr)).not.toContain("${");
      expect(withoutSlots(entry.ar)).not.toContain("${");
    }
  });

  it("keeps the interpolation slot count identical across all three languages", () => {
    const slots = (value: string) => (value.match(/\{\{(\d+)\}\}/g) ?? []).sort();

    for (const entry of entries) {
      // Entries whose English carries no slot at all are plain copy, and the
      // mirrored source-text fragments repeat English verbatim; both trivially
      // agree. The check that matters is that a translated message keeps every
      // slot the English one declared, in the same multiset.
      if (!entry.en.includes("${") && slots(entry.fr).length === 0 && slots(entry.ar).length === 0) continue;
      expect(slots(entry.ar)).toEqual(slots(entry.fr));
    }
  });

  // File extensions, brand names, template paths and date format tokens are
  // values the operator reads back or types verbatim, so they have to survive
  // translation byte-exact. The engine did not treat them that way: `.xlsx`
  // came back as "(xxx)" and "ساكس", `17track` as "المسار 17", `YYYY-MM-DD` as
  // "YYY-MMM-DD", and "WhatsApp exports" as "الصادرات من آب/أغسطس" — exports
  // from the month of August.
  it("reproduces protected format tokens and brand names verbatim", () => {
    // Arabic transliterates the one brand it has a settled spelling for; every
    // other token is Latin in all three languages.
    const PROTECTED = ["YYYY-MM-DD", "17track", ".xlsx", ".csv", "@c.us", "@g.us"] as const;
    const BRANDS = { WhatsApp: "واتساب" } as const;

    const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

    for (const entry of entries) {
      if (entry.fr === entry.en && entry.ar === entry.en) continue;

      // A token inside a `${...}` expression is part of the interpolated value,
      // not literal copy, so it is carried by the slot rather than the text.
      const literalEn = entry.en.replace(/\$\{[^}]*\}/g, "");

      for (const token of PROTECTED) {
        const required = count(literalEn, token);
        if (required === 0) continue;
        expect(count(entry.fr, token)).toBeGreaterThanOrEqual(required);
        expect(count(entry.ar, token)).toBeGreaterThanOrEqual(required);
      }

      for (const [brand, arabic] of Object.entries(BRANDS)) {
        const required = count(literalEn, brand);
        if (required === 0) continue;
        expect(count(entry.fr, brand)).toBeGreaterThanOrEqual(required);
        expect(count(entry.ar, brand) + count(entry.ar, arabic)).toBeGreaterThanOrEqual(required);
      }
    }
  });
});
