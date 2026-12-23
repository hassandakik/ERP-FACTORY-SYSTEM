import { BrandedBaleLabelPreview } from "@/components/BrandedBaleLabelPreview";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { withGermanGoodsBaleBrand } from "@/lib/germanGoodsBaleLabels";
import { resolveLabelPrintBranding } from "@/lib/labelPrintBranding";
import type { LabelPreviewCardProps } from "../types";

export function LabelPreviewCard({ item, designColor, printFormat }: LabelPreviewCardProps) {
  useLabelDesignColors();
  const companyName = useOptionalCompany()?.selectedCompany?.name;
  const [label] = withGermanGoodsBaleBrand([{
    referenceNumber: item.newRef,
    articleCode: item.articleCode || "",
    pieces: 1,
    approxWeightKg: item.weightKg || "0",
    productName: item.productName || "",
  }], companyName);
  return (
    <div className="min-w-0 w-full max-w-sm">
      <BrandedBaleLabelPreview
        label={label}
        branding={resolveLabelPrintBranding(label, designColor)}
        format={printFormat === "STICKER" ? "sticker" : printFormat}
      />
      <p className="mt-1 text-xs text-muted-foreground">Priority markings use the confirmed assignment at print time.</p>
    </div>
  );
}
