/** Draws the off-screen statement card to a canvas, for the PNG export and the WhatsApp image. */
export async function captureStatementCard(el: HTMLElement) {
  const html2canvas = (await import("html2canvas")).default;
  return html2canvas(el, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: "#ffffff",
    logging: false,
    width: 1060,
    height: el.scrollHeight,
    windowWidth: 1060,
    windowHeight: el.scrollHeight,
  });
}
