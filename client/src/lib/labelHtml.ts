import { generateBrandedBaleLabelBatch, type BrandedLabelFormat } from "./brandedBaleLabelHtml";
import { effectiveLabelDesignSlot, resolveLabelPrintBranding } from "./labelPrintBranding";
import {
  currentVersionedLabelBanners,
  prefetchVersionedLabelBanner,
  type LabelData,
  type A4DesignColor,
} from "./labelHtmlHelpers";

export {
  formatLabelNum,
  resolvePriorityLabelColor,
  validatePriorityLabelColor,
  renderPriorityColorBox,
  priorityColorBoxCss,
  renderLegacyPriorityLogo,
  A4_DESIGN_OPTIONS,
  setBannerTimestamps,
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

/** Share only the confirmed artwork actually used by this print batch. The
 * caller refreshes the company palette before preparing either print format. */
export async function prefetchBannersForPrint(
  labels: readonly LabelData[],
  designColor?: A4DesignColor
): Promise<void> {
  const selected = new Set(labels.map((label) => effectiveLabelDesignSlot(label, designColor)));
  await Promise.all(
    currentVersionedLabelBanners()
      .filter(({ slug }) => selected.has(slug))
      .map(({ slug, timestamp }) => prefetchVersionedLabelBanner(slug, timestamp))
  );
}

export type LabelRender = (() => string) & { prepare?: () => Promise<void> };

export function withSelectedLabelArtwork(
  render: () => string,
  labels: readonly LabelData[],
  designColor?: A4DesignColor
): LabelRender {
  return Object.assign(render, { prepare: () => prefetchBannersForPrint(labels, designColor) });
}
