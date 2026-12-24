import { balePrefix } from "@shared/baleArticleCodes";
import type { LabelData } from "./labelHtmlHelpers";

function bannerForArticle(articleCode: string): string | undefined {
  switch (
    articleCode
      .trim()
      .toUpperCase()
      .match(/^H&M(10|11|12|13)[0-9]+$/)?.[1]
  ) {
    // "Cream #0" uses the existing "white" slot. Names and colors may be edited.
    case "10":
      return "white";
    case "11":
      return "purple";
    case "12":
      return "green";
    case "13":
      return "gold";
  }
}

export function germanGoodsBaleBannerForCompany(
  articleCode: string | null | undefined,
  companyName?: string | null
): string | undefined {
  return articleCode && balePrefix(companyName) === "H&M" ? bannerForArticle(articleCode) : undefined;
}

export function germanGoodsBaleBanner(label: LabelData): string | undefined {
  return label.defaultLogo === "H&M" ? bannerForArticle(label.articleCode) : undefined;
}

export function allHaveGermanGoodsBaleBanners(labels: LabelData[]): boolean {
  return labels.length > 0 && labels.every(germanGoodsBaleBanner);
}

export function needsFactoryBaleBannerPicker(format: string, designColor: string | undefined, labels: LabelData[]) {
  return format === "A4" && !designColor && (labels.length === 0 || labels.some((label) => !germanGoodsBaleBanner(label) && !label.designColor && !label.customerLogoUrl));
}

export function withGermanGoodsBaleBrand(labels: LabelData[], companyName?: string | null): LabelData[] {
  if (balePrefix(companyName) !== "H&M") return labels;
  return labels.map((label) => (bannerForArticle(label.articleCode) ? { ...label, defaultLogo: "H&M" } : label));
}
