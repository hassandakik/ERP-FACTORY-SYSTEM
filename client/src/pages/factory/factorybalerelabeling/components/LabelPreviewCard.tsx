import { BrandedBaleLabelPreview } from "@/components/BrandedBaleLabelPreview";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import type { LabelPreviewCardProps } from "../types";

/** Existing label preview remains a sample only; live printing is integrated in Phase 2. */
export function LabelPreviewCard({ item, designColor, printFormat }: LabelPreviewCardProps) {
  const { colors } = useLabelDesignColors();
  const option = colors.find((color) => color.value === designColor);
  return (
    <div className="min-w-0 w-full max-w-sm">
      <BrandedBaleLabelPreview
        label={{
          referenceNumber: item.newRef,
          articleCode: item.articleCode || "",
          pieces: 1,
          approxWeightKg: item.weightKg || "0",
          productName: item.productName || "",
        }}
        branding={{
          category: option?.label ?? "",
          colorHex: option?.color ?? "#FFFFFF",
          artworkUrl: option?.previewUrl || undefined,
        }}
        format={printFormat === "STICKER" ? "sticker" : "paper"}
      />
      <p className="mt-1 text-xs text-muted-foreground">New label design preview — current printer layout unchanged until rollout.</p>
    </div>
  );
}
