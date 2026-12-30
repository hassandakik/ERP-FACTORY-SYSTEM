import { documentHeading } from "@shared/universal-excel/appearanceSettings";
import { loadPageBrand } from "@/lib/printAccent";
import { formatDateTime } from "@/lib/format";

/** Width in pixels of a report drawn as a picture. */
export const REPORT_CARD_WIDTH = 1060;

const COMPANY_MARK = "data-report-company";

/** The last line of a report picture: whose report it is and when it was made. */
export function reportCardFooter(): string {
  return `<div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:5px 12px;font-size:10px;color:#9ca3af;text-align:right;">
        <span ${COMPANY_MARK}></span> &nbsp;·&nbsp; ${formatDateTime(new Date())}
      </div>`;
}

type DrawPicture = typeof import("html2canvas").default;

const loadDrawing = (): Promise<DrawPicture> => import("html2canvas").then((module) => module.default);

/**
 * Draws an off-screen report (built with the `PRINT` colours) as a picture, in
 * the current company's name and accent colour.
 */
export async function captureReportCard(card: HTMLElement, loadDraw = loadDrawing): Promise<HTMLCanvasElement> {
  const [draw, brand] = await Promise.all([loadDraw(), loadPageBrand()]);
  for (const [name, color] of brand?.variables ?? []) card.style.setProperty(name, color);
  for (const mark of card.querySelectorAll(`[${COMPANY_MARK}]`))
    mark.textContent = brand?.heading ?? documentHeading(null);
  return draw(card, {
    // 2x is still crisp on WhatsApp, and far smaller than 3x.
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: "#ffffff",
    logging: false,
    width: REPORT_CARD_WIDTH,
    height: card.scrollHeight,
    windowWidth: REPORT_CARD_WIDTH,
    windowHeight: card.scrollHeight,
  });
}
