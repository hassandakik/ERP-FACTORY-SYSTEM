import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHUNK_BUDGET_KB,
  evaluateBundleBudget,
  isBundleBudgetWarningSuppressible,
  OVERSIZE_CHUNK_BUDGETS_KB,
  type BudgetChunk,
} from "../build/viteBundleBudgetPlugin";

function chunk(overrides: Partial<BudgetChunk> & Pick<BudgetChunk, "name">): BudgetChunk {
  return {
    fileName: `assets/${overrides.name}-hash.js`,
    isEntry: false,
    imports: [],
    bytes: 1000,
    moduleIds: [],
    ...overrides,
  };
}

const options = {
  defaultChunkBudgetKb: 100,
  oversizeChunkBudgetsKb: { "big-vendor": 300 },
  staticGraphBudgetsKb: { "entry:index": 150 },
};

describe("frontend bundle-size budget", () => {
  it("no longer hides chunk growth behind a 3000 kB warning limit", () => {
    const vite = readFileSync("vite.config.ts", "utf8");
    expect(vite).not.toMatch(/chunkSizeWarningLimit:\s*\d/);
    expect(vite).toContain("chunkSizeWarningLimit: DEFAULT_CHUNK_BUDGET_KB");
    expect(vite).toContain("bundleBudgetPlugin()");
    expect(DEFAULT_CHUNK_BUDGET_KB).toBeLessThanOrEqual(650);
    for (const budget of Object.values(OVERSIZE_CHUNK_BUDGETS_KB)) {
      expect(budget).toBeLessThan(3000);
    }
  });

  it("passes a bundle that fits every budget", () => {
    const report = evaluateBundleBudget(
      [
        chunk({ name: "index", isEntry: true, bytes: 60_000, imports: ["assets/shared-hash.js"] }),
        chunk({ name: "shared", bytes: 80_000 }),
        chunk({ name: "big-vendor", bytes: 290_000 }),
      ],
      options,
    );
    expect(report.violations).toEqual([]);
    expect(report.staticGraphs).toEqual([
      { label: "entry:index", fileName: "assets/index-hash.js", kb: 140, budgetKb: 150 },
    ]);
  });

  it("fails an ordinary chunk over the default budget", () => {
    const report = evaluateBundleBudget(
      [chunk({ name: "index", isEntry: true }), chunk({ name: "big-vendor" }), chunk({ name: "Page", bytes: 100_100 })],
      options,
    );
    expect(report.violations).toEqual(["chunk assets/Page-hash.js is 100.1 kB, over its 100 kB budget"]);
  });

  it("holds a named exception to its own ceiling", () => {
    const report = evaluateBundleBudget(
      [chunk({ name: "index", isEntry: true }), chunk({ name: "big-vendor", bytes: 301_000 })],
      options,
    );
    expect(report.violations).toEqual([
      'chunk assets/big-vendor-hash.js is 301 kB, over its 300 kB budget (named exception "big-vendor")',
    ]);
  });

  it("fails when the eagerly loaded graph outgrows its budget", () => {
    const report = evaluateBundleBudget(
      [
        chunk({ name: "index", isEntry: true, bytes: 90_000, imports: ["assets/shared-hash.js"] }),
        chunk({ name: "shared", bytes: 90_000 }),
        chunk({ name: "big-vendor" }),
      ],
      options,
    );
    expect(report.violations).toEqual([
      "static graph entry:index (assets/index-hash.js) is 180 kB, over its 150 kB budget",
    ]);
  });

  it("flags stale exceptions and unbudgeted startup graphs", () => {
    const report = evaluateBundleBudget(
      [
        chunk({ name: "index", isEntry: true }),
        chunk({ name: "ErpShell", moduleIds: ["/repo/client/src/app/ErpShell.tsx"] }),
      ],
      options,
    );
    expect(report.violations).toEqual([
      'oversize budget "big-vendor" matches no chunk; remove or rename it',
      "static graph shell:ErpShell (assets/ErpShell-hash.js) has no budget; add one",
    ]);
  });

  it("only suppresses Vite's generic large-chunk warning", () => {
    expect(
      isBundleBudgetWarningSuppressible({
        plugin: "builtin:vite-reporter",
        message: "\n(!) Some chunks are larger than 650 kB after minification.",
      }),
    ).toBe(true);
    expect(isBundleBudgetWarningSuppressible({ plugin: "builtin:vite-reporter", message: "other" })).toBe(false);
    expect(isBundleBudgetWarningSuppressible({ plugin: "x", message: "Some chunks are larger than" })).toBe(false);
  });
});
