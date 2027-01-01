/**
 * Phase 4 stylesheet contracts for the Factory blue theme: each unified theme's
 * rules are keyed to its own `data-app-shell` marker, and the Factory light and
 * dark surfaces resolve through the Factory hue. They read CSS only; how the
 * shells set that marker, load their stylesheet and wire phone layout is
 * checked on rendered shells in tests/ui/app-shell-theme-scoping.test.tsx.
 * Neither substitutes for screenshot and interaction QA in a running browser.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readModuleFamily } from "../../../scripts/lib/readModuleFamily.mjs";

const root = process.cwd();
// Stylesheets may be split into ordered parts under the file-size policy; read them together.
const read = (path: string) => readModuleFamily(join(root, "client/src", path));

describe("Factory blue theme Phase 4 rendering contracts", () => {
  it("keys each unified theme stylesheet to its own app shell only", () => {
    for (const [mode, otherModes] of [
      ["factory", ["properties", "erp"]],
      ["properties", ["factory", "erp"]],
    ] as const) {
      const css = read(`styles/${mode}-unified-theme.css`);
      expect(css).toContain(`:root[data-app-shell="${mode}"]`);
      expect(css).toContain(`--${mode}-hue: 217;`);
      for (const other of otherModes) {
        expect(css).not.toContain(`data-app-shell="${other}"`);
      }
    }
    // Properties and POS pages share the ERP design (PropertiesShell and PosShell
    // load the ERP sheet), so it also keys those shells; it must still never reach
    // the Factory shell.
    const erp = read("styles/erp-unified-theme.css");
    expect(erp).toContain(':root:is([data-app-shell="erp"], [data-app-shell="properties"], [data-app-shell="pos"])');
    expect(erp).toContain("--erp-hue: 217;");
    expect(erp).not.toContain('data-app-shell="factory"');
  });

  it("provides blue semantic surfaces for both light and dark Factory modes", () => {
    const css = read("styles/factory-unified-theme.css");
    const light = css.match(/:root\[data-app-shell="factory"\]\s*\{([\s\S]*?)\n\}/)?.[1];
    const dark = css.match(/:root\.dark\[data-app-shell="factory"\]\s*\{([\s\S]*?)\n\}/)?.[1];
    expect(light).toBeDefined();
    expect(dark).toBeDefined();
    for (const block of [light ?? "", dark ?? ""]) {
      for (const token of [
        "background",
        "sidebar",
        "sidebar-accent",
        "border",
        "card-border",
        "muted",
        "accent",
        "primary",
        "ring",
      ]) {
        expect(block, `missing --${token}`).toMatch(new RegExp(`--${token}:\\s*var\\(--factory-hue\\)`));
      }
    }
    expect(css).toMatch(/\[data-factory-workspace="true"\]\s*\{\s*background-color:\s*hsl\(var\(--background\)\)/);
  });

  it("draws Production Targets with theme tokens that carry their own light and dark values", () => {
    // No page palette is left, so a dark surface can no longer leak into light mode.
    const sources = [
      "pages/factory/bale-stock-entry/FactoryProductionTargets.tsx",
      "pages/factory/bale-stock-entry/FactoryProductionTargetsContent.tsx",
      "pages/factory/bale-stock-entry/productionTargetColumns.tsx",
      "pages/factory/productiontargets/ProductionBonusesLauncher.tsx",
    ].map((path) => readFileSync(join(root, "client/src", path), "utf8"));
    for (const source of sources) {
      expect(source).not.toMatch(/import "[^"]*\.css"/);
      expect(source).not.toMatch(/#[\da-fA-F]{6}\b|dark:(?:bg|text|border)-/);
    }
    const table = sources[2];
    expect(table).toContain("bg-brand-soft text-brand-soft-foreground");
    expect(table).toContain("bg-destructive-soft");
    for (const sheet of ["styles/factory-unified-theme.css", "styles/factory-unified-hue-accents.css"]) {
      expect(read(sheet)).not.toContain("production-targets");
    }
  });

  it("keeps Location Inventory light/dark surfaces tied to Factory hue", () => {
    // The page draws its surfaces with theme tokens, which carry the hue and the dark values.
    const folder = "pages/factory/factorylocationinventory/";
    const locations = read(`${folder}FactoryLocationInventoryLocationView.tsx`);
    const products = read(`${folder}FactoryLocationInventoryProductTable.tsx`);
    expect(locations).toContain("bg-card");
    expect(locations).toContain("bg-brand-soft text-brand-soft-foreground");
    expect(products).toContain("bg-card");
    for (const source of [locations, products]) expect(source).not.toMatch(/#[\da-fA-F]{6}\b/);
  });
});
