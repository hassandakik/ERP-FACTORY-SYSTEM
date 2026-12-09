import { describe, expect, it } from "vitest";

import {
  compareThemeTokens,
  countPaletteUtilities,
  measurePageStylesheets,
  measurePaletteUtilities,
} from "../scripts/audit-theme-tokens.mjs";
import { transformSource } from "../scripts/codemod-semantic-colour-tokens.mjs";
import { readRatchet } from "../scripts/lib/ratchets.mjs";

describe("theme token ratchet", () => {
  it("counts raw palette utilities with variants and opacity, not semantic tokens", () => {
    const source = '<div className="bg-green-500/10 text-green-700 dark:text-green-400 hover:border-slate-200" />';
    expect(countPaletteUtilities(source)).toBe(4);
    expect(countPaletteUtilities('<div className="bg-success-soft text-muted-foreground border-border" />')).toBe(0);
  });

  it("fails a new page stylesheet and a file that gains a palette utility", () => {
    const baseline = { pageStylesheets: ["a.css"], paletteUtilities: { total: 2, files: { "a.tsx": 2 } } };
    expect(
      compareThemeTokens(
        { pageStylesheets: ["a.css", "b.css"], paletteUtilities: { "a.tsx": 3, "b.tsx": 1 } },
        baseline
      )
    ).toHaveLength(3);
    expect(compareThemeTokens({ pageStylesheets: [], paletteUtilities: { "a.tsx": 1 } }, baseline)).toEqual([]);
  });

  it("holds the client to its reviewed baseline", () => {
    const baseline = readRatchet("theme-token-ratchet") as {
      pageStylesheets: string[];
      paletteUtilities: { total: number; files: Record<string, number> };
    };
    const current = { pageStylesheets: measurePageStylesheets(), paletteUtilities: measurePaletteUtilities() };
    expect(compareThemeTokens(current, baseline)).toEqual([]);
  });
});

describe("semantic colour codemod", () => {
  it("maps a status recipe to tokens and drops the dark variants the tokens replace", () => {
    expect(transformSource('<span className="bg-green-500/10 text-green-700 dark:text-green-400">x</span>').text).toBe(
      '<span className="bg-success-soft text-success-soft-foreground">x</span>'
    );
    expect(
      transformSource('cn("border border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40")').text
    ).toBe('cn("border border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground")');
    expect(transformSource('"text-slate-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-gray-800"').text).toBe(
      '"text-muted-foreground hover:bg-muted"'
    );
    expect(transformSource('"bg-red-600 hover:bg-red-700 text-white"').text).toBe(
      '"bg-destructive hover:bg-destructive/90 text-white"'
    );
  });

  it("puts text on a solid status fill on its -foreground token and trims removed dark utilities", () => {
    expect(transformSource('"bg-red-500 text-red-950"').text).toBe('"bg-destructive text-destructive-foreground"');
    // Dark success/warning fills are too light for white text, so those fills and their text stay raw.
    const solidSuccess = '"bg-emerald-700 text-emerald-50 dark:bg-emerald-700"';
    expect(transformSource(solidSuccess)).toEqual({ text: solidSuccess, changed: 0 });
    expect(transformSource('"dark:text-green-400 text-green-700 p-2"').text).toBe('"text-success-soft-foreground p-2"');
  });

  it("leaves aliased hues, dark surfaces and unmatched dark variants alone", () => {
    for (const source of [
      '"bg-blue-50 text-violet-700 dark:text-blue-300"',
      '"bg-slate-900 text-slate-400"',
      '"bg-white dark:bg-slate-900"',
    ]) {
      expect(transformSource(source)).toEqual({ text: source, changed: 0 });
    }
  });
});
