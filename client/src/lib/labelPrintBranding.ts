import { inferBaleGrade } from "@shared/baleArticleCodes";
import { germanGoodsBaleBanner } from "./germanGoodsBaleLabels";
import type { BaleLabelBranding } from "./brandedBaleLabelHtml";
import { getDesignBannerUrl, getLabelDesignSlot, type LabelData } from "./labelHtmlHelpers";

/** Reserved non-slug selected by the explicit No Branding action. */
export const NO_LABEL_BRANDING = "__blank__";

const emptyBranding: BaleLabelBranding = { category: "", colorHex: "#FFFFFF" };

export function automaticLabelDesignSlot(label: LabelData): string | undefined {
  const grade = inferBaleGrade(label.articleCode);
  if (grade === "#1") return "purple";
  if (grade === "#2") return "green";
  if (grade === "#3") return "gold";
  if (grade === "#4") return "white";
  return undefined;
}

export function effectiveLabelDesignSlot(label: LabelData, batchDesign?: string): string | undefined {
  if (batchDesign === NO_LABEL_BRANDING || label.customerLogoUrl) return undefined;
  return germanGoodsBaleBanner(label) || label.designColor || batchDesign || automaticLabelDesignSlot(label);
}

/** German Goods grade routing remains automatic; customer artwork is never a generated wordmark. */
export function resolveLabelPrintBranding(label: LabelData, batchDesign?: string): BaleLabelBranding {
  if (batchDesign === NO_LABEL_BRANDING) return { ...emptyBranding };
  if (label.customerLogoUrl) return { ...emptyBranding, artworkUrl: label.customerLogoUrl };
  const slug = effectiveLabelDesignSlot(label, batchDesign);
  if (!slug) return { ...emptyBranding };
  const slot = getLabelDesignSlot(slug);
  if (!slot) return { ...emptyBranding };
  // The old seeded red slot name is not a user-uploaded wordmark.
  const category = slug === "red" && slot.label === "HMD Intl (#5)" ? "Red (#5)" : slot.label;
  return { category, colorHex: slot.color, artworkUrl: getDesignBannerUrl(slug) || undefined };
}

/** RAW ZPL is monochrome. Anything with artwork, a design or saved priority
 * goes through the browser instead of silently discarding the colored panel. */
export function requiresColorLabelPrinting(labels: LabelData[], batchDesign?: string): boolean {
  return labels.some((label) => !!label.priorityColor || !!label.customerLogoUrl || !!effectiveLabelDesignSlot(label, batchDesign));
}
