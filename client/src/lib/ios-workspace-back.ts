import { requestSystemBack } from "./system-back";

// The bundled iOS WebView has no browser toolbar. Reserve only the leading
// screen edge for Back. Safari and other browsers own their native gestures.
export function installIosWorkspaceBack(doc: Document) {
  let start: { x: number; y: number; id: number; direction: number } | null = null;
  const reset = () => {
    start = null;
  };
  function begin(event: TouchEvent) {
    reset();
    if (event.touches.length !== 1 || event.defaultPrevented) return;
    const touch = event.touches[0];
    const rtl = doc.documentElement.dir === "rtl";
    const distance = rtl ? doc.documentElement.clientWidth - touch.clientX : touch.clientX;
    if (distance < 0 || distance > 20) return;
    start = { x: touch.clientX, y: touch.clientY, id: touch.identifier, direction: rtl ? -1 : 1 };
  }
  function end(event: TouchEvent) {
    const origin = start;
    reset();
    if (!origin || event.defaultPrevented || event.touches.length) return;
    const touch = event.changedTouches[0];
    if (!touch || touch.identifier !== origin.id) return;
    const delta = (touch.clientX - origin.x) * origin.direction;
    if (delta >= 72 && delta > 2 * Math.abs(touch.clientY - origin.y)) requestSystemBack();
  }
  doc.addEventListener("touchstart", begin, { passive: true });
  doc.addEventListener("touchend", end, { passive: true });
  doc.addEventListener("touchcancel", reset);
  doc.addEventListener("visibilitychange", reset);
  return () => {
    doc.removeEventListener("touchstart", begin);
    doc.removeEventListener("touchend", end);
    doc.removeEventListener("touchcancel", reset);
    doc.removeEventListener("visibilitychange", reset);
  };
}
