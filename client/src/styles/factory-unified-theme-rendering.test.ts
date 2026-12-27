/**
 * Phase 4 stylesheet contracts for the Factory blue theme: each unified theme's
 * rules are keyed to its own `data-app-shell` marker, and the Factory light and
 * dark surfaces resolve through the Factory hue. They read CSS only; how the
 * shells set that marker, load their stylesheet and wire phone layout is
 * checked on rendered shells in tests/ui/app-shell-theme-scoping.test.tsx.
 * Neither substitutes for screenshot and interaction QA in a running browser.
 */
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

  it("does not apply dark Production Targets surfaces in light Factory mode", () => {
    const css = read("styles/factory-production-targets-palette.css");
    const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)].flatMap((match) =>
      match[1].split(",").map((selector) => selector.trim())
    );
    const surfaces = selectors.filter(
      (selector) =>
        selector.includes(".production-targets-modern") && !/\.pt-btn-(primary|violet)(:hover|$)/.test(selector)
    );
    expect(surfaces.length).toBeGreaterThan(10);
    for (const selector of surfaces) {
      expect(selector).toMatch(/^:root\.dark\[data-app-shell="factory"\]/);
    }
    const accents = read("styles/factory-unified-hue-accents.css");
    expect(accents).toContain(
      ':root.dark[data-app-shell="factory"] .production-targets-modern .pt-staff-table .pt-worker-row:hover'
    );
    const light = read("pages/factory/productiontargets/productionTargetsTableAndLightTheme.css");
    expect(light).toContain(".light .production-targets-modern .pt-hero");
    expect(light).toContain(".light .production-targets-modern .pt-kpi");
    expect(light).toContain(".light .production-targets-modern .pt-staff-table");
  });

  it("keeps Location Inventory light/dark surfaces tied to Factory hue", () => {
    const css = read("pages/factory/factory-location-inventory/FactoryLocationInventoryRedesign.css");
    expect(css).toContain(".factory-location-inventory");
    expect(css).toContain(".dark .factory-location-inventory");
    expect(css).toContain("var(--factory-hue)");
    expect(css).toContain("hsl(var(--card))");
    expect(css).not.toMatch(/#[\da-fA-F]{6}\b/);
  });
});
