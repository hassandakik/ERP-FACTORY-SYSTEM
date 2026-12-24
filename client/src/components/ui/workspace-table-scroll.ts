/** Wide tables keep their horizontal scrollport. Native sticky positioning
 * is relative to that port, so move its sticky inset as main scrolls. */
export function headerOffset(top: number, height: number, headerHeight: number) {
  return Math.max(0, Math.min(-top, height - headerHeight));
}

const CAPPED_SCROLLERS = [".overflow-auto", ".overflow-y-auto"]
  .flatMap((scroller) => [`${scroller}[class*="max-h-"]`, `${scroller}[style*="max-height"]`])
  .join(",");
const SHARED_TABLE_CAP = "max-h-(--workspace-table-max-height)";

/** Marks scrollers with the shared table cap, and capped ones whose direct child is a table, so mobile-viewport.css can lift the cap. */
export function markCappedTableScrollers(page: ParentNode) {
  for (const scroller of page.querySelectorAll<HTMLElement>(`${CAPPED_SCROLLERS},[class~="${SHARED_TABLE_CAP}"]`)) {
    const holdsTable = Array.from(scroller.children).some((child) =>
      child.matches("table, [data-table-scroll-region]")
    );
    if (holdsTable || scroller.classList.contains(SHARED_TABLE_CAP)) scroller.dataset.cappedTableScroll = "true";
    else delete scroller.dataset.cappedTableScroll;
  }
}

export function bindWorkspaceHeaders(page: HTMLElement) {
  const main = page.closest<HTMLElement>("#main-content");
  if (!main) return;

  let frame: number | undefined;
  const update = () => {
    frame = undefined;
    const top = main.getBoundingClientRect().top + main.clientTop;
    const updates: { head: HTMLElement; offset: number }[] = [];
    for (const head of page.querySelectorAll<HTMLElement>("thead.sticky.top-0")) {
      const table = head.closest("table");
      if (!table || !getComputedStyle(head).getPropertyValue("--workspace-page-table").trim()) continue;
      const rect = table.getBoundingClientRect();
      const offset = headerOffset(rect.top - top, rect.height, head.offsetHeight);
      if (head.style.getPropertyValue("--workspace-header-offset") !== offset + "px") {
        updates.push({ head, offset });
      }
    }
    for (const { head, offset } of updates) {
      head.style.setProperty("--workspace-header-offset", offset + "px");
    }
  };
  const schedule = () => {
    if (frame === undefined) frame = requestAnimationFrame(update);
  };
  const resized = () => {
    markCappedTableScrollers(page);
    schedule();
  };
  markCappedTableScrollers(page);
  const contents = new MutationObserver(resized);
  contents.observe(page, { childList: true, subtree: true });
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resized);
  observer?.observe(page);
  observer?.observe(main);
  main.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  schedule();
  return () => {
    contents.disconnect();
    observer?.disconnect();
    main.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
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
