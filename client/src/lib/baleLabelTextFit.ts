/**
 * Measure the actual loaded font and shrink only text that exceeds its allocated
 * space. Never truncate article names, codes, weight or the human-readable REF.
 */
export function fitBaleLabelText(doc: Document): void {
  const view = doc.defaultView;
  if (!view) return;
  for (const element of Array.from(doc.querySelectorAll<HTMLElement>("[data-fit-text]"))) {
    const content = element.firstElementChild as HTMLElement | null;
    if (!content) continue;
    const labelWidth = element.closest<HTMLElement>(".branded-label")?.clientWidth || 0;
    // Hidden preview frames and jsdom do not have layout. Once a real label
    // has dimensions, a collapsed field must never silently print.
    if (!labelWidth) continue;
    if (!element.clientWidth || !element.clientHeight) {
      throw new Error("A label field has no printable space. Adjust the print format and retry.");
    }
    // Reset on preview resize so larger panels can recover their original type.
    element.style.removeProperty("font-size");
    const initial = parseFloat(view.getComputedStyle(element).fontSize);
    if (!Number.isFinite(initial) || initial <= 0) continue;
    const minimum = Math.min(initial, Math.max(4, labelWidth * 0.022));
    const fits = () =>
      content.scrollHeight <= element.clientHeight + 1 &&
      content.scrollWidth <= element.clientWidth + 1;
    if (fits()) continue;
    let size = initial;
    while (!fits() && size > minimum) {
      size = Math.max(minimum, size * 0.9);
      element.style.fontSize = size + "px";
    }
    if (!fits()) throw new Error("A label field cannot fit without clipping. Adjust the print format and retry.");
  }
}
