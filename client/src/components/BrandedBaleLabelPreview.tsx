import {
  BRANDED_LABEL_DIMENSIONS,
  generateBrandedBaleLabelHtml,
  type BaleLabelBranding,
  type BrandedLabelFormat,
} from "@/lib/brandedBaleLabelHtml";
import type { LabelData } from "@/lib/labelHtmlHelpers";

/** Render the actual Phase 1 label HTML, not an unrelated lookalike. No script execution or printing. */
export function BrandedBaleLabelPreview({
  label,
  branding,
  format = "sticker",
}: {
  label: LabelData;
  branding: BaleLabelBranding;
  format?: BrandedLabelFormat;
}) {
  const dimensions = BRANDED_LABEL_DIMENSIONS[format];
  return (
    <iframe
      title="New bale label design preview"
      sandbox="allow-same-origin"
      className="block w-full max-w-xl rounded-sm border bg-white"
      style={{ aspectRatio: dimensions.ratio, height: "auto" }}
      srcDoc={generateBrandedBaleLabelHtml(label, branding, format, true)}
      data-testid="branded-bale-label-preview"
    />
  );
}
