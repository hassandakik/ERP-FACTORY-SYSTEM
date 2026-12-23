import { BrandedBaleLabelPreview } from "@/components/BrandedBaleLabelPreview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getLabelBannerImageUrl, type LabelData } from "@/lib/labelHtmlHelpers";
import { DEFAULT_PRIORITY_SCAN_COLOR } from "@shared/priorityScanColors";
import { useState } from "react";
import type { BannerColor } from "./BannerEditActions";

const exampleLabel: LabelData = {
  referenceNumber: "00084721",
  productName: "LADIES SWEATER",
  articleCode: "H&M11024",
  approxWeightKg: "45",
  pieces: 1,
};

export function LabelBrandingPreview({
  color,
  category,
  colorHex,
}: {
  color: BannerColor;
  category: string;
  colorHex: string;
}) {
  const [priority, setPriority] = useState(false);
  const [format, setFormat] = useState<"sticker" | "paper">("sticker");
  const branding = {
    category,
    colorHex,
    artworkUrl: color.hasCustom ? getLabelBannerImageUrl(color.slug, color.lastModified) : undefined,
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" data-testid={"button-preview-branding-" + color.slug}>
          Preview new label
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New label design</DialogTitle>
          <DialogDescription>Sample bale only. The new print layout will be enabled after printer verification.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={format === "sticker" ? "default" : "outline"} onClick={() => setFormat("sticker")}>
              Sticker (3 × 1.97 in)
            </Button>
            <Button type="button" size="sm" variant={format === "paper" ? "default" : "outline"} onClick={() => setFormat("paper")}>
              Paper detail
            </Button>
            <Button type="button" size="sm" variant={priority ? "default" : "outline"} aria-pressed={priority} onClick={() => setPriority(!priority)}>
              {priority ? "Hide priority example" : "Show priority example"}
            </Button>
          </div>
          <BrandedBaleLabelPreview
            label={{ ...exampleLabel, priorityColor: priority ? DEFAULT_PRIORITY_SCAN_COLOR : null }}
            branding={branding}
            format={format}
          />
          {!color.hasCustom && <p className="text-sm text-muted-foreground">Upload your logo artwork to fill the brand panel.</p>}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
