import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

/**
 * Mobile layout contract (mobile audit, phase F).
 *
 * Every record table must say how it behaves on phones: card layout (`<Table mobileLayout="cards">`,
 * `MobileCardsTable`, `useMobileCardTable`) or deliberate side-by-side scroll
 * (`mobileLayout="scroll"`, `data-mobile-matrix`). Fixed multi-column grids need a responsive
 * prefix (`sm:grid-cols-4`) so they do not squeeze into a phone width.
 *
 * Files that predate the contract are listed in `mobile-layout-baseline.json`; the lists may only
 * shrink. A new violation fails here: opt the table into cards, mark the matrix, or add a phone
 * breakpoint to the grid.
 */

const ROOT = path.resolve(__dirname, "../..");
const SCAN_DIRS = ["client/src/pages", "client/src/components"];
const baseline = JSON.parse(readFileSync(path.join(__dirname, "mobile-layout-baseline.json"), "utf8")) as {
  tables: string[];
  fixedGrids: string[];
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (entry.endsWith(".tsx") && !/\.test\.tsx$/.test(entry)) out.push(full);
  }
  return out;
}

const TABLE = /<table[\s>]|<Table[\s>]/g;
const DECLARED = /mobileLayout=|MobileCardsTable|useMobileCardTable|data-mobile-matrix/g;
const FIXED_GRID = /(?<![\w:-])grid-cols-(?:[4-9]|1[0-2])\b/;
// Print, PDF, image and WhatsApp templates render for paper or images, not the phone viewport.
const EXEMPT = /Print|print|Pdf|PDF|WhatsApp|Whatsapp|Image|Template|Label|Sticker|Receipt|components\/ui\//;

const files = SCAN_DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
  .map((file) => path.relative(ROOT, file).split(path.sep).join("/"))
  .filter((file) => !EXEMPT.test(file));

function undeclaredTables(file: string): boolean {
  const source = readFileSync(path.join(ROOT, file), "utf8");
  const tables = source.match(TABLE)?.length ?? 0;
  const declared = source.match(DECLARED)?.length ?? 0;
  return tables > declared;
}

function fixedGrid(file: string): boolean {
  return FIXED_GRID.test(readFileSync(path.join(ROOT, file), "utf8"));
}

describe("mobile layout contract", () => {
  it("every record table declares its phone layout", () => {
    const allowed = new Set(baseline.tables);
    const offenders = files.filter((file) => undeclaredTables(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("fixed multi-column grids carry a phone breakpoint", () => {
    const allowed = new Set(baseline.fixedGrids);
    const offenders = files.filter((file) => fixedGrid(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("the baseline only lists files that still need it", () => {
    const stale = [
      ...baseline.tables.filter((file) => !files.includes(file) || !undeclaredTables(file)),
      ...baseline.fixedGrids.filter((file) => !files.includes(file) || !fixedGrid(file)),
    ];
    expect(stale).toEqual([]);
  });
});
