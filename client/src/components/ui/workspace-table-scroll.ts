const CAPPED_SCROLLERS = [".overflow-auto", ".overflow-y-auto", ".overflow-x-auto"]
  .flatMap((scroller) => [`${scroller}[class*="max-h-"]`, `${scroller}[style*="max-height"]`])
  .join(",");
const SHARED_TABLE_CAP = "max-h-(--workspace-table-max-height)";

/** Whether the scroller is a frame around a table: one of its children is a table, or a lone wrapper of one. */
function framesTable(scroller: Element): boolean {
  const children = Array.from(scroller.children);
  if (children.some((child) => child.matches("table, [data-table-scroll-region]"))) return true;
  return children.length === 1 && children[0].matches("div") && framesTable(children[0]);
}

/** Marks scrollers with the shared table cap, and capped ones that frame a table, so mobile-viewport.css can lift the cap. */
export function markCappedTableScrollers(page: ParentNode) {
  for (const scroller of page.querySelectorAll<HTMLElement>(`${CAPPED_SCROLLERS},[class~="${SHARED_TABLE_CAP}"]`)) {
    if (scroller.classList.contains(SHARED_TABLE_CAP) || framesTable(scroller)) {
      scroller.dataset.cappedTableScroll = "true";
    } else delete scroller.dataset.cappedTableScroll;
  }
}

/** Keeps the marks current while the page's content changes. Returns the cleanup. */
export function bindCappedTableScrollers(page: HTMLElement) {
  let frame: number | undefined;
  const update = () => {
    frame = undefined;
    markCappedTableScrollers(page);
  };
  const contents = new MutationObserver(() => {
    frame ??= requestAnimationFrame(update);
  });
  markCappedTableScrollers(page);
  contents.observe(page, { childList: true, subtree: true });
  return () => {
    contents.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}

export function tableViewport(scroller: HTMLElement) {
  const main = scroller.closest<HTMLElement>("#main-content");
  if (main && getComputedStyle(scroller).getPropertyValue("--workspace-page-table").trim()) {
    const top = main.getBoundingClientRect().top + main.clientTop;
    return {
      start: Math.max(0, top - scroller.getBoundingClientRect().top),
      height: main.clientHeight,
    };
  }
  return { start: Math.max(0, scroller.scrollTop), height: scroller.clientHeight };
}
