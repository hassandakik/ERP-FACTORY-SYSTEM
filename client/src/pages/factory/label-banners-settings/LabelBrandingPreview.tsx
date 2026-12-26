import type { Dispatch, SetStateAction } from "react";
import { BrandedBaleLabelPreview } from "@/components/BrandedBaleLabelPreview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getLabelBannerImageUrl, type LabelData } from "@/lib/labelHtmlHelpers";
import { DEFAULT_PRIORITY_SCAN_COLOR } from "@shared/priorityScanColors";
import { useState } from "react";
import type { BannerColor } from "./BannerEditActions";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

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
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [priority, setPriority] = useState(false);
  const [format, setFormat] = useState<"sticker" | "A4" | "A5">("sticker");
  const branding = {
    category,
    colorHex,
    artworkUrl: color.hasCustom ? getLabelBannerImageUrl(color.slug, color.lastModified) : undefined,
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" data-testid={"button-preview-branding-" + color.slug}>
          {t("factory-stock.previewNewLabel")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("factory-stock.newLabelDesign")}</DialogTitle>
          <DialogDescription>{t("factory-stock.sampleBaleOnlyThis")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Sticker31972Button format={format} setFormat={setFormat} />
            <Button
              type="button"
              size="sm"
              variant={format === "A4" ? "default" : "outline"}
              onClick={() => setFormat("A4")}
            >
              {t("factory-stock.a4Sheet")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={format === "A5" ? "default" : "outline"}
              onClick={() => setFormat("A5")}
            >
              {t("factory-stock.a5TwoSheets")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={priority ? "default" : "outline"}
              aria-pressed={priority}
              onClick={() => setPriority(!priority)}
            >
              {priority ? t("factory-stock.hidePriorityExample") : t("factory-stock.showPriorityExample")}
            </Button>
          </div>
          <BrandedBaleLabelPreview
            label={{ ...exampleLabel, priorityColor: priority ? DEFAULT_PRIORITY_SCAN_COLOR : null }}
            branding={branding}
            format={format}
          />
          {!color.hasCustom && (
            <p className="text-sm text-muted-foreground">{t("factory-stock.uploadYourLogoArtwork")}</p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function Sticker31972Button({
  format,
  setFormat,
}: {
  format: "sticker" | "A4" | "A5";
  setFormat: Dispatch<SetStateAction<"sticker" | "A4" | "A5">>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      type="button"
      size="sm"
      variant={format === "sticker" ? "default" : "outline"}
      onClick={() => setFormat("sticker")}
    >
      {t("factory-stock.sticker31972")}
    </Button>
  );
}
