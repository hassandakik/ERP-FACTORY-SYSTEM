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
 * Boxes wider than a phone (`w-96`, `w-[400px]`, `min-w-[24rem]`) need a breakpoint (`sm:w-96`),
 * and controls revealed by `group-hover` must also show on touch screens (`touch:opacity-100`).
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
  fixedWidths: string[];
  hoverOnly: string[];
  tinyText: string[];
  bottomBars: string[];
  dragOnly: string[];
  cappedCards: string[];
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
// A fixed box of 288px or more without a breakpoint prefix. Tables are covered by the card rule,
// and decorative absolutely positioned glows and skeletons do not take layout space.
const FIXED_WIDTH =
  /(?<![\w:-])(?:w|min-w)-(?:\[(?:2[89]\d|[3-9]\d\d|\d{4,})px\]|\[(?:1[89]|[2-9]\d)rem\]|72|80|96)(?![\w-])/;
const FIXED_WIDTH_EXEMPT_LINE =
  /<table|<Table|MobileCardsTable|<th[\s>]|<td[\s>]|absolute|Skeleton|PopoverContent|DropdownMenuContent|max-(?:sm|md):w-full|"w-full min-w-/;
const HOVER_ONLY = /opacity-0[^"`]*group-hover:opacity|group-hover:opacity[^"`]*opacity-0/;
const HOVER_ONLY_EXEMPT_LINE = /touch:|pointer-coarse:|group-focus-within:opacity[^"`]*touch:/;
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

function lineMatch(file: string, pattern: RegExp, exempt: RegExp): boolean {
  return readFileSync(path.join(ROOT, file), "utf8")
    .split("\n")
    .some((line) => pattern.test(line) && !exempt.test(line));
}

// Text under 11px is unreadable on a phone; print templates are already exempt by file name.
const TINY_TEXT = /(?<![\w:-])text-\[(?:[5-9]|10)px\]/;
const TINY_TEXT_EXEMPT_LINE = /print:|sr-only/;
// A bar pinned to the bottom edge must clear the home indicator and the shell's bottom nav.
const BOTTOM_BAR = /(?<![\w:-])fixed\b[^"`]*(?<![\w:-])bottom-0\b|(?<![\w:-])bottom-0\b[^"`]*(?<![\w:-])fixed\b/;
const BOTTOM_BAR_EXEMPT_LINE =
  /safe-area|safe-bottom|env\(|mobile-bottom-nav-height|phoneActionBarClasses|inset-0|sm:bottom|md:bottom|top-\d|hidden (?:sm|md|lg):/;
// Reordering by drag alone is impossible on touch; offer MoveButtons or a touch sensor too.
const DRAGGABLE = /\bdraggable(?:=\{(?!false\})|: |\s*$)/m;
const TOUCH_REORDER = /MoveButtons|InlineOrderButtons|TouchSensor|PointerSensor|useSortable|moveItem|onMove(?:Up|Down)/;
// A desktop scroll cap around card rows traps a page of cards in a small inner scroller on phones.
const SCROLL_CAP = /(?<![\w:-])max-h-\[\d+(?:px|rem|vh|dvh)\][^"`]*overflow-(?:auto|y-auto|y-scroll)/;
const SCROLL_CAP_RELEASED = /max-sm:max-h-none|max-md:max-h-none|sm:max-h-|md:max-h-/;
const CARD_TABLE = /mobileLayout="cards"|<MobileCardsTable/;

function cappedCards(file: string): boolean {
  const lines = readFileSync(path.join(ROOT, file), "utf8").split("\n");
  return lines.some(
    (line, i) =>
      SCROLL_CAP.test(line) &&
      !SCROLL_CAP_RELEASED.test(line) &&
      lines.slice(i, i + 4).some((next) => CARD_TABLE.test(next))
  );
}

const tinyText = (file: string) => lineMatch(file, TINY_TEXT, TINY_TEXT_EXEMPT_LINE);
const bottomBar = (file: string) => lineMatch(file, BOTTOM_BAR, BOTTOM_BAR_EXEMPT_LINE);
function dragOnly(file: string): boolean {
  const source = readFileSync(path.join(ROOT, file), "utf8");
  return DRAGGABLE.test(source) && !TOUCH_REORDER.test(source);
}

const fixedWidth = (file: string) => lineMatch(file, FIXED_WIDTH, FIXED_WIDTH_EXEMPT_LINE);
const hoverOnly = (file: string) => lineMatch(file, HOVER_ONLY, HOVER_ONLY_EXEMPT_LINE);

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

  it("boxes wider than a phone carry a breakpoint", () => {
    const allowed = new Set(baseline.fixedWidths);
    const offenders = files.filter((file) => fixedWidth(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("hover-revealed controls also show on touch screens", () => {
    const allowed = new Set(baseline.hoverOnly);
    const offenders = files.filter((file) => hoverOnly(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("text is at least 11px outside print templates", () => {
    const allowed = new Set(baseline.tinyText);
    const offenders = files.filter((file) => tinyText(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("fixed bottom bars clear the safe area and the bottom nav", () => {
    const allowed = new Set(baseline.bottomBars);
    const offenders = files.filter((file) => bottomBar(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("drag-to-reorder has a touch alternative", () => {
    const allowed = new Set(baseline.dragOnly);
    const offenders = files.filter((file) => dragOnly(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("card tables are not trapped in a desktop scroll cap on phones", () => {
    const allowed = new Set(baseline.cappedCards);
    const offenders = files.filter((file) => cappedCards(file) && !allowed.has(file));
    expect(offenders).toEqual([]);
  });

  it("phone dialogs keep 16px inputs and 44px buttons", () => {
    const css = readFileSync(path.join(ROOT, "client/src/styles/mobile/mobile-browser-compat-layout.css"), "utf8");
    expect(css).toMatch(/\[role="dialog"\]\[role="dialog"\][\s\S]*?font-size: 16px/);
    expect(css).toMatch(
      /\[role="alertdialog"\]\[role="alertdialog"\][\s\S]*?button:not\(\[data-compact-control="true"\]\)/
    );
  });

  it("the baseline only lists files that still need it", () => {
    const stale = [
      ...baseline.fixedWidths.filter((file) => !files.includes(file) || !fixedWidth(file)),
      ...baseline.hoverOnly.filter((file) => !files.includes(file) || !hoverOnly(file)),
      ...baseline.tables.filter((file) => !files.includes(file) || !undeclaredTables(file)),
      ...baseline.fixedGrids.filter((file) => !files.includes(file) || !fixedGrid(file)),
      ...baseline.tinyText.filter((file) => !files.includes(file) || !tinyText(file)),
      ...baseline.bottomBars.filter((file) => !files.includes(file) || !bottomBar(file)),
      ...baseline.dragOnly.filter((file) => !files.includes(file) || !dragOnly(file)),
      ...baseline.cappedCards.filter((file) => !files.includes(file) || !cappedCards(file)),
    ];
    expect(stale).toEqual([]);
  });
});
