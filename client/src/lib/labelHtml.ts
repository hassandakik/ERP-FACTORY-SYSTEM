import { generateBrandedBaleLabelBatch, type BrandedLabelFormat } from "./brandedBaleLabelHtml";
import { resolveLabelPrintBranding } from "./labelPrintBranding";
import type { LabelData, A4DesignColor } from "./labelHtmlHelpers";

export {
  formatLabelNum,
  resolvePriorityLabelColor,
  validatePriorityLabelColor,
  renderPriorityColorBox,
  priorityColorBoxCss,
  renderLegacyPriorityLogo,
  A4_DESIGN_OPTIONS,
  setBannerTimestamps,
  prefetchBannersForPrint,
} from "./labelHtmlHelpers";
export type { LabelData, A4DesignColor } from "./labelHtmlHelpers";

function printBatch(labels: LabelData[], format: BrandedLabelFormat, designColor?: A4DesignColor) {
  return generateBrandedBaleLabelBatch(
    labels.map((label) => ({ label, branding: resolveLabelPrintBranding(label, designColor) })),
    format
  );
}

export function generateCombinedLabelsHtml(labels: LabelData[], designColor?: A4DesignColor) {
  return printBatch(labels, "A4", designColor);
}

export function generateA5LabelsHtml(labels: LabelData[], designColor?: A4DesignColor) {
  return printBatch(labels, "A5", designColor);
}

export function generateStickerLabelsHtml(labels: LabelData[], designColor?: A4DesignColor) {
  return printBatch(labels, "sticker", designColor);
}
