/** Wide tables keep their horizontal scrollport. Native sticky positioning
 * is relative to that port, so move its sticky inset as main scrolls. */
export function headerOffset(top: number, height: number, headerHeight: number) {
  return Math.max(0, Math.min(-top, height - headerHeight));
}

/** A capped overflow wrapper written directly around a table. */
const CAPPED_TABLE_FRAME = ':is(.overflow-auto, .overflow-y-auto):is([class*="max-h-"], [style*="max-height"])';
/** Anything capped at the shared workspace table height. */
const WORKSPACE_TABLE_CAP = '[class*="max-h-(--workspace-table-max-height)"]';
export const TABLE_FRAME_ATTRIBUTE = "data-workspace-table-frame";

function markFrame(frame: Element | null | undefined) {
  if (frame && !frame.hasAttribute(TABLE_FRAME_ATTRIBUTE)) frame.setAttribute(TABLE_FRAME_ATTRIBUTE, "true");
}

/** Mark the elements the page-scroll stylesheet releases: capped wrappers whose
 * direct child is a table, and anything capped at the workspace table height.
 * Critical mobile CSS stays free of :has() (Firefox 110-120 is in the supported
 * baseline) and of class-string matches, so this replaces
 * `wrapper:has(> table, > [data-table-scroll-region])` and
 * `[class*="max-h-(--workspace-table-max-height)"]` there. */
export function markTableFrames(page: ParentNode) {
  for (const child of page.querySelectorAll<HTMLElement>("table, [data-table-scroll-region]")) {
    const frame = child.parentElement;
    if (frame?.matches(CAPPED_TABLE_FRAME)) markFrame(frame);
  }
  for (const capped of page.querySelectorAll(WORKSPACE_TABLE_CAP)) markFrame(capped);
}

export function bindWorkspaceHeaders(page: HTMLElement) {
  const main = page.closest<HTMLElement>("#main-content");
  if (!main) return;

  let frame: number | undefined;
  // Tables mount and grow the page after the route renders, which the resize
  // observer reports; scrolling alone never adds a table.
  let remark = true;
  const update = () => {
    frame = undefined;
    if (remark) {
      remark = false;
      markTableFrames(page);
    }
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
  const scheduleMark = () => {
    remark = true;
    schedule();
  };
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleMark);
  observer?.observe(page);
  observer?.observe(main);
  main.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", scheduleMark);
  schedule();
  return () => {
    observer?.disconnect();
    main.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", scheduleMark);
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
