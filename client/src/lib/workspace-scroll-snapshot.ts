export type ScrollRegionSnapshot = {
  key: string;
  top: number;
  left: number;
  anchor?: { key: string; offset: number };
};

const REGION_SELECTOR =
  "[data-history-scroll-region], [data-table-scroll-region], [data-horizontal-scroll-region], [data-testid$='-scroll-region']";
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

// On a retained visit the pixels are already restored. Keep the same visible
// record in place if a background response inserts or resizes preceding rows.
// Never replay a stale offset after the operator takes control.
export function followRestoredRows(main: HTMLElement, snapshots: ScrollRegionSnapshot[]) {
  if (!snapshots.some((item) => item.anchor)) return;
  const available = regions(main);
  const targets = snapshots.flatMap(({ key, top, anchor }) => {
    const node = available.get(key);
    if (!node || !anchor || top === 0 || differs(node.scrollTop, top)) return [];
    return [{ node, anchor, row: ownedRows(node).find((candidate) => rowKey(candidate) === anchor.key) }];
  });
  if (!targets.length) return;

  function align() {
    for (const target of targets) {
      const { node, anchor } = target;
      if (!node.isConnected) continue;
      if (!target.row?.isConnected || rowKey(target.row) !== anchor.key) {
        target.row = ownedRows(node).find((candidate) => rowKey(candidate) === anchor.key);
      }
      if (!target.row || !visible(target.row)) continue;
      const delta = target.row.getBoundingClientRect().top - node.getBoundingClientRect().top - anchor.offset;
      if (differs(delta, 0)) node.scrollTop += delta;
    }
  }

  const observer = new MutationObserver(align);
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
  const timer = window.setTimeout(stop, 10000);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const event of inputs) window.removeEventListener(event, stop, true);
  }
  for (const event of inputs) window.addEventListener(event, stop, { capture: true, passive: true });
  observer.observe(main, { subtree: true, childList: true, characterData: true });
  align();
  return stop;
}
