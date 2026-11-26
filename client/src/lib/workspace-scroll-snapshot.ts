export type ScrollRegionSnapshot = {
  key: string;
  top: number;
  left: number;
  anchor?: { key: string; offset: number };
};

const REGION_SELECTOR = "[data-history-scroll-region], [data-table-scroll-region], [data-testid$='-scroll-region']";
const ROW_SELECTOR = "[data-history-row], [data-row-id], [data-testid^='row-']";

function rowKey(row: Element): string | null {
  return row.getAttribute("data-history-row") ?? row.getAttribute("data-row-id") ?? row.getAttribute("data-testid");
}

function visible(node: HTMLElement): boolean {
  return node.clientHeight > 0 && node.clientWidth > 0 && node.getClientRects().length > 0;
}

function regions(main: HTMLElement): Map<string, HTMLElement> {
  const result = new Map<string, HTMLElement>([["main", main]]);
  const counts = new Map<string, number>();
  for (const node of main.querySelectorAll<HTMLElement>(REGION_SELECTOR)) {
    const base =
      node.getAttribute("data-history-scroll-region") ??
      node.getAttribute("data-testid") ??
      node.getAttribute("aria-label") ??
      "table";
    const index = counts.get(base) ?? 0;
    counts.set(base, index + 1);
    if (visible(node)) result.set(`${base}:${index}`, node);
  }
  return result;
}

function ownedRows(node: HTMLElement): HTMLElement[] {
  return Array.from(node.querySelectorAll<HTMLElement>(ROW_SELECTOR)).filter((row) => {
    if (row.getAttribute("aria-hidden") === "true" || !visible(row)) return false;
    const nested = row.closest(REGION_SELECTOR);
    // Page-scrolling tables may have a horizontal wrapper without vertical overflow.
    return (
      !nested ||
      nested === node ||
      (node.id === "main-content" && nested instanceof HTMLElement && nested.scrollHeight <= nested.clientHeight + 1)
    );
  });
}

export function captureWorkspaceScroll(main: HTMLElement): ScrollRegionSnapshot[] {
  return Array.from(regions(main))
    .slice(0, 80)
    .map(([key, node]) => {
      const bounds = node.getBoundingClientRect();
      const row = ownedRows(node).find((candidate) => {
        const rect = candidate.getBoundingClientRect();
        return rect.bottom > bounds.top && rect.top < bounds.bottom;
      });
      const id = row && rowKey(row);
      return {
        key,
        top: node.scrollTop,
        left: node.scrollLeft,
        ...(id && row ? { anchor: { key: id, offset: row.getBoundingClientRect().top - bounds.top } } : {}),
      };
    });
}

const differs = (a: number, b: number) => Math.abs(a - b) > 1;

/** Returns whether the region already sits at its saved record/pixel position. */
function restoreRegion(node: HTMLElement, saved: ScrollRegionSnapshot): boolean {
  node.scrollLeft = saved.left;
  const anchor = saved.anchor;
  const row = anchor && ownedRows(node).find((candidate) => rowKey(candidate) === anchor.key);
  let settled: boolean;
  if (row && anchor) {
    const delta = row.getBoundingClientRect().top - node.getBoundingClientRect().top - anchor.offset;
    settled = !differs(delta, 0);
    if (!settled) node.scrollTop += delta;
  } else {
    if (differs(node.scrollTop, saved.top)) node.scrollTop = saved.top;
    settled = !anchor && !differs(node.scrollTop, saved.top);
  }
  return settled && !differs(node.scrollLeft, saved.left);
}

/** Apply pixels first to materialize virtual rows; refine to the record on a later pass. */
export function restoreWorkspaceScroll(main: HTMLElement, snapshots: ScrollRegionSnapshot[]): boolean {
  const available = regions(main);
  let ready = true;
  for (const saved of snapshots) {
    const node = available.get(saved.key);
    const settled = node ? restoreRegion(node, saved) : false;
    ready = ready && settled;
  }
  return ready;
}
