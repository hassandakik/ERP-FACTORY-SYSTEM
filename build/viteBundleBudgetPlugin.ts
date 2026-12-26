import type { Plugin } from "vite";

/**
 * Frontend bundle-size budget.
 *
 * Vite's `chunkSizeWarningLimit` is a single global number and only warns, so
 * it used to sit at 3000 kB to keep the four known-large lazy chunks quiet —
 * which meant no ordinary page chunk could ever trip it. This plugin replaces
 * that with an enforced budget:
 *
 *  - every chunk must fit the default per-chunk budget, which is also the
 *    value given to Vite as `chunkSizeWarningLimit`;
 *  - the few chunks that are large by design are named here, each with its own
 *    ceiling a little above its measured size, so they cannot grow unnoticed
 *    either; and
 *  - the static (eagerly loaded) JS graph of the entry and each authenticated
 *    shell has a ceiling, since that is what users pay for on first load.
 *
 * Exceeding any budget fails the build. Raising one is a deliberate, reviewed
 * edit to this file, not a silenced warning.
 *
 * Sizes are minified, uncompressed bytes in kB (1000 bytes), the unit Vite's
 * own size report and `chunkSizeWarningLimit` use.
 */

/** Per-chunk ceiling for any chunk not listed in OVERSIZE_CHUNK_BUDGETS_KB. */
export const DEFAULT_CHUNK_BUDGET_KB = 650;

/**
 * Chunks that are intentionally larger than the default. Each one must stay a
 * lazy boundary (viteInitialChunkAuditPlugin keeps them out of the startup
 * graph). Keyed by Rollup chunk name — the file name without its hash.
 * Measured sizes are recorded so the headroom is visible in review.
 */
export const OVERSIZE_CHUNK_BUDGETS_KB: Readonly<Record<string, number>> = {
  // Spreadsheet editor; loaded only by the spreadsheet surfaces. ~2710 kB.
  "fortune-sheet-vendor": 2800,
  // Non-English DOM translator and its Arabic/French catalogs; loaded only
  // when a non-English language is selected. ~2010 kB on 2026-12-26, once
  // the build stopped repeating the language labels (viteCompactTranslationsPlugin.ts).
  ApplicationInterfaceTranslator: 2350,
  // Excel export writer; loaded on export. ~930 kB.
  "exceljs-vendor": 975,
  // SheetJS import/export; loaded on import/export. ~863 kB.
  "xlsx-vendor": 900,
};

/**
 * Ceilings for the eagerly loaded JS of the entry and each authenticated shell
 * (the chunk plus everything it statically imports). Measured on 2026-12-09
 * after the Drizzle schema left the shells and the ui-vendor/form-vendor
 * chunks were dropped: entry ~999 kB, ErpShell ~1464 kB, FactoryShell
 * ~1380 kB, PosShell ~1427 kB, PropertiesShell ~1208 kB.
 */
export const STATIC_GRAPH_BUDGETS_KB: Readonly<Record<string, number>> = {
  "entry:index": 1050,
  "shell:ErpShell": 1540,
  "shell:FactoryShell": 1450,
  "shell:PosShell": 1500,
  "shell:PropertiesShell": 1270,
};

const SHELL_MARKERS: Readonly<Record<string, string>> = {
  "/client/src/app/ErpShell.tsx": "shell:ErpShell",
  "/client/src/app/FactoryShell.tsx": "shell:FactoryShell",
  "/client/src/app/PosShell.tsx": "shell:PosShell",
  "/client/src/app/PropertiesShell.tsx": "shell:PropertiesShell",
};

export interface BudgetChunk {
  fileName: string;
  name: string;
  isEntry: boolean;
  imports: string[];
  bytes: number;
  moduleIds: string[];
}

export interface BudgetReport {
  chunks: Array<{ fileName: string; name: string; kb: number; budgetKb: number }>;
  staticGraphs: Array<{ label: string; fileName: string; kb: number; budgetKb: number | null }>;
  violations: string[];
}

function toKb(bytes: number): number {
  return Math.round(bytes / 100) / 10;
}

function staticClosureBytes(start: BudgetChunk, byFileName: Map<string, BudgetChunk>): number {
  const visited = new Set<string>();
  const pending = [start];
  let total = 0;
  while (pending.length > 0) {
    const chunk = pending.pop();
    if (!chunk || visited.has(chunk.fileName)) continue;
    visited.add(chunk.fileName);
    total += chunk.bytes;
    for (const imported of chunk.imports) {
      const next = byFileName.get(imported);
      if (next) pending.push(next);
    }
  }
  return total;
}

interface BudgetLimits {
  defaultChunkBudgetKb: number;
  oversizeChunkBudgetsKb: Readonly<Record<string, number>>;
  staticGraphBudgetsKb: Readonly<Record<string, number>>;
}

function checkChunk(chunk: BudgetChunk, limits: BudgetLimits, violations: string[]): BudgetReport["chunks"][number] {
  const isException = chunk.name in limits.oversizeChunkBudgetsKb;
  const budgetKb = isException ? limits.oversizeChunkBudgetsKb[chunk.name] : limits.defaultChunkBudgetKb;
  const kb = toKb(chunk.bytes);
  if (kb > budgetKb) {
    const suffix = isException ? ` (named exception "${chunk.name}")` : "";
    violations.push(`chunk ${chunk.fileName} is ${kb} kB, over its ${budgetKb} kB budget${suffix}`);
  }
  return { fileName: chunk.fileName, name: chunk.name, kb, budgetKb };
}

/**
 * A budget key that matches nothing is stale: the chunk or shell was renamed
 * (and its replacement is now unbudgeted or at the default) or it went away.
 * Either way the list should be updated.
 */
function checkUnusedKeys(budgets: Readonly<Record<string, number>>, seen: Set<string>, describe: (key: string) => string, violations: string[]): void {
  for (const key of Object.keys(budgets)) {
    if (!seen.has(key)) violations.push(describe(key));
  }
}

function staticGraphLabels(chunk: BudgetChunk): string[] {
  const labels = chunk.isEntry ? [`entry:${chunk.name}`] : [];
  const moduleIds = chunk.moduleIds.map((id) => id.replaceAll("\\", "/"));
  for (const [marker, label] of Object.entries(SHELL_MARKERS)) {
    if (moduleIds.some((id) => id.includes(marker))) labels.push(label);
  }
  return labels;
}

function checkStaticGraph(
  label: string,
  chunk: BudgetChunk,
  byFileName: Map<string, BudgetChunk>,
  limits: BudgetLimits,
  violations: string[],
): BudgetReport["staticGraphs"][number] {
  const kb = toKb(staticClosureBytes(chunk, byFileName));
  const budgetKb = limits.staticGraphBudgetsKb[label] ?? null;
  if (budgetKb === null) {
    violations.push(`static graph ${label} (${chunk.fileName}) has no budget; add one`);
  } else if (kb > budgetKb) {
    violations.push(`static graph ${label} (${chunk.fileName}) is ${kb} kB, over its ${budgetKb} kB budget`);
  }
  return { label, fileName: chunk.fileName, kb, budgetKb };
}

/** Pure evaluation of a bundle against the budget; exported for tests. */
export function evaluateBundleBudget(chunks: BudgetChunk[], options: Partial<BudgetLimits> = {}): BudgetReport {
  const limits: BudgetLimits = {
    defaultChunkBudgetKb: options.defaultChunkBudgetKb ?? DEFAULT_CHUNK_BUDGET_KB,
    oversizeChunkBudgetsKb: options.oversizeChunkBudgetsKb ?? OVERSIZE_CHUNK_BUDGETS_KB,
    staticGraphBudgetsKb: options.staticGraphBudgetsKb ?? STATIC_GRAPH_BUDGETS_KB,
  };
  const violations: string[] = [];
  const byFileName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));

  const chunkReport = chunks.map((chunk) => checkChunk(chunk, limits, violations));
  checkUnusedKeys(
    limits.oversizeChunkBudgetsKb,
    new Set(chunks.map((chunk) => chunk.name)),
    (name) => `oversize budget "${name}" matches no chunk; remove or rename it`,
    violations,
  );

  const staticGraphs = chunks.flatMap((chunk) =>
    staticGraphLabels(chunk).map((label) => checkStaticGraph(label, chunk, byFileName, limits, violations)),
  );
  checkUnusedKeys(
    limits.staticGraphBudgetsKb,
    new Set(staticGraphs.map((graph) => graph.label)),
    (label) => `static graph budget "${label}" matches no entry or shell chunk; remove or rename it`,
    violations,
  );

  return { chunks: chunkReport, staticGraphs, violations };
}

export function isBundleBudgetWarningSuppressible(log: { plugin?: string; message?: string }): boolean {
  return (
    log.plugin === "builtin:vite-reporter" &&
    typeof log.message === "string" &&
    log.message.includes("Some chunks are larger than")
  );
}

export function bundleBudgetPlugin(): Plugin {
  return {
    name: "erp-frontend-bundle-budget",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks: BudgetChunk[] = [];
      for (const item of Object.values(bundle)) {
        if (item.type !== "chunk") continue;
        chunks.push({
          fileName: item.fileName,
          name: item.name,
          isEntry: item.isEntry,
          imports: item.imports,
          bytes: Buffer.byteLength(item.code, "utf8"),
          moduleIds: Object.keys(item.modules),
        });
      }

      const report = evaluateBundleBudget(chunks);
      if (report.violations.length > 0) {
        this.error(
          [
            "[bundle-budget] Frontend bundle-size budget exceeded (see build/viteBundleBudgetPlugin.ts):",
            ...report.violations.map((violation) => `  - ${violation}`),
          ].join("\n"),
        );
      }

      for (const chunk of report.chunks) {
        if (chunk.budgetKb !== DEFAULT_CHUNK_BUDGET_KB) {
          this.info(`[bundle-budget] ${chunk.name}: ${chunk.kb} kB of ${chunk.budgetKb} kB (named exception)`);
        }
      }
      for (const graph of report.staticGraphs) {
        this.info(`[bundle-budget] ${graph.label} static graph: ${graph.kb} kB of ${graph.budgetKb} kB`);
      }

      this.emitFile({
        type: "asset",
        fileName: "bundle-budget-report.json",
        source: JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            defaultChunkBudgetKb: DEFAULT_CHUNK_BUDGET_KB,
            oversizeChunkBudgetsKb: OVERSIZE_CHUNK_BUDGETS_KB,
            staticGraphBudgetsKb: STATIC_GRAPH_BUDGETS_KB,
            ...report,
          },
          null,
          2,
        ),
      });
    },
  };
}
