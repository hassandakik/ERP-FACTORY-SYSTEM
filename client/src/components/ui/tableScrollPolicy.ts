export function describeScrolling(scrollDescription: string | undefined, unclipped: boolean) {
  return (
    scrollDescription ??
    (unclipped ? "Scroll horizontally to view additional columns." : "Scroll to view additional rows and columns.")
  );
}

export function stickyColumnClasses(stickyFirstColumn: boolean | undefined, cards: boolean) {
  return (
    stickyFirstColumn &&
    !cards &&
    "[&_tr>*:first-child]:sticky [&_tr>*:first-child]:start-0 [&_tr>*:first-child]:z-20 [&_thead_tr>*:first-child]:bg-muted [&_tbody_tr>*:first-child]:bg-background [&_tr>*:first-child]:shadow-[1px_0_0_hsl(var(--border))] rtl:[&_tr>*:first-child]:shadow-[-1px_0_0_hsl(var(--border))]"
  );
}

export function resolveOverflow(wrapperClassName: string | undefined, maxHeight: string | undefined) {
  const unclipped = /overflow-visible/.test(wrapperClassName ?? "");
  // Callers that size the region themselves (an explicit cap or overflow) keep their own scroll.
  const callerScroll = Boolean(maxHeight) || /overflow-y-|overflow-auto|max-h-/.test(wrapperClassName ?? "");
  return { unclipped, callerScroll };
}
