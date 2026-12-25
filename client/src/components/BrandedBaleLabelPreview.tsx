import { useCallback, useEffect, useRef, useState } from "react";
import {
  BRANDED_LABEL_DIMENSIONS,
  generateBrandedBaleLabelHtml,
  type BaleLabelBranding,
  type BrandedLabelFormat,
} from "@/lib/brandedBaleLabelHtml";
import { trimBaleLabelArtwork } from "@/lib/baleLabelArtwork";
import { fitBaleLabelText } from "@/lib/baleLabelTextFit";
import type { LabelData } from "@/lib/labelHtmlHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { printingCatalog } from "@/i18n/catalog/printing";

/** The preview uses the same document and measured text fitting as the printer. */
export function BrandedBaleLabelPreview({
  label,
  branding,
  format = "sticker",
}: {
  label: LabelData;
  branding: BaleLabelBranding;
  format?: BrandedLabelFormat;
}) {
  const { t } = useModuleTranslation(printingCatalog);
  const dimensions = BRANDED_LABEL_DIMENSIONS[format];
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [fitError, setFitError] = useState(false);

  const fit = useCallback(() => {
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;
    try {
      trimBaleLabelArtwork(doc);
      fitBaleLabelText(doc);
      setFitError(false);
    } catch {
      setFitError(true);
    }
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [fit]);

  return (
    <div className="w-full max-w-xl">
      <iframe
        ref={frameRef}
        title={t("printing.baleLabelPrint")}
        sandbox="allow-same-origin"
        className="block w-full rounded-sm border bg-white"
        style={{ aspectRatio: dimensions.ratio, height: "auto" }}
        srcDoc={generateBrandedBaleLabelHtml(label, branding, format, true)}
        onLoad={() => {
          const doc = frameRef.current?.contentDocument;
          if (doc?.fonts) void doc.fonts.ready.then(fit, fit);
          else fit();
        }}
        data-testid="branded-bale-label-preview"
      />
      {fitError && <p className="text-sm text-destructive">{t("printing.labelFieldTooLong")}</p>}
    </div>
  );
}
