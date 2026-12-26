import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_REF_SAC_LABELS, type RefSacLabelLayout } from "@shared/factoryRefSacLabels";
import { barcodeDataUrl, formatRefSacLabelPrice, formatRefSacWeight } from "./refSacLabelHtml";
import type { useRefSacLabelPrinting } from "./useRefSacLabelPrinting";
import { isZebraMode } from "@/lib/zebraPrint";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type Props = {
  printing: ReturnType<typeof useRefSacLabelPrinting>;
  selected: string[];
  latest: string[];
  visible: string[];
  availableCount: number;
  disabled: boolean;
  onSelectVisible: () => void;
  onClearSelection: () => void;
};

type LabelJob = NonNullable<Props["printing"]["job"]>;

function LabelPreview({ label }: { label: LabelJob["labels"][number] }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="min-w-0 max-w-[3in] space-y-1 rounded border bg-white p-3 text-center text-black">
      <p className="truncate text-xs font-bold">{label.companyName}</p>
      <p className="text-lg font-bold">{t("factory-stock.refSac")}</p>
      <p className="break-words text-sm font-semibold">{label.productName}</p>
      <p className="text-xs">
        {label.articleCode} · {formatRefSacWeight(label.weightKg)} KG
        {label.price ? " · " + formatRefSacLabelPrice(label.price) : ""}
      </p>
      <img
        src={barcodeDataUrl(label.barcodeSvg)}
        className="mx-auto h-10 w-full"
        alt={t("factory-stock.barcode", { referenceNumber: String(label.referenceNumber) })}
      />
      <p className="font-bold">{label.referenceNumber}</p>
      <p className="text-xs">{tNode("factory-stock.masterBale", { masterReference: label.masterReference })}</p>
    </div>
  );
}

function PrintingNotices({
  printing,
  selected,
  availableCount,
}: Pick<Props, "printing" | "selected" | "availableCount">) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      {(availableCount > MAX_REF_SAC_LABELS || selected.length > MAX_REF_SAC_LABELS) && (
        <p className="text-sm text-muted-foreground">
          {tNode("factory-stock.maximumLabelsPerJob", { MAX_REF_SAC_LABELS })}
        </p>
      )}
      {printing.pending && <p role="status">{t("factory-stock.preparingLabelJob")}</p>}
      {printing.message && (
        <p role={printing.error ? "alert" : "status"} className="break-words text-sm">
          {printing.message}
        </p>
      )}
    </>
  );
}

export function RefSacLabelControls({
  printing,
  selected,
  latest,
  visible,
  availableCount,
  disabled,
  onSelectVisible,
  onClearSelection,
}: Props) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const busy = disabled || printing.pending;
  const job = printing.job;
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (job) previewRef.current?.scrollIntoView({ block: "nearest" });
  }, [job]);
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label={t("factory-stock.refSacLabelPrinting")}>
      <div>
        <h3 className="font-semibold">{t("factory-stock.printRefSacLabels")}</h3>
        <p className="text-sm text-muted-foreground">{t("factory-stock.dedicatedCode128Labels")}</p>
      </div>
      <PaperFormatSection busy={busy} printing={printing} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={busy || !visible.length} onClick={onSelectVisible}>
          {t("factory-stock.selectAvailableOnPage")}
        </Button>
        <Button variant="outline" className="min-h-11" disabled={busy || !selected.length} onClick={onClearSelection}>
          {t("factory-stock.clearSelection")}
        </Button>
        <PrintSelectedButton busy={busy} selected={selected} printing={printing} />
        <PrintAllAvailableButton busy={busy} availableCount={availableCount} printing={printing} />
        {latest.length > 0 && <PrintLatestBatchButton busy={busy} printing={printing} latest={latest} />}
      </div>
      <PrintingNotices printing={printing} selected={selected} availableCount={availableCount} />
      {job && (
        <div ref={previewRef} className="space-y-3 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">{tNode("factory-stock.previewLabelS", { count: job.labels.length })}</h4>
            <Button variant="ghost" className="min-h-11" disabled={busy} onClick={printing.clear}>
              {t("factory-stock.closePreview")}
            </Button>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {job.labels.slice(0, 3).map((label) => (
              <LabelPreview key={label.referenceNumber} label={label} />
            ))}
          </div>
          {job.labels.length > 3 && (
            <p className="text-xs text-muted-foreground">
              {tNode("factory-stock.previewing3OfLabels", { count: job.labels.length })}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t("factory-stock.useActualSize100")}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" disabled={busy} onClick={() => void printing.browserPrint()}>
              {t("factory-stock.printSavePdf")}
            </Button>
            {job.layout === "sticker" && isZebraMode() && (
              <Button variant="outline" className="min-h-11" disabled={busy} onClick={printing.zebraPrint}>
                {t("factory-stock.sendToZebra")}
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function PaperFormatSection({ busy, printing }: { busy: boolean; printing: Props["printing"] }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="space-y-1">
        <span className="block text-sm font-medium">{t("factory-stock.paperFormat")}</span>
        <select
          className="h-11 rounded-md border border-input bg-background px-3 text-base"
          disabled={busy}
          value={printing.layout}
          onChange={(event) => printing.setLayout(event.target.value as RefSacLabelLayout)}
        >
          <option value="sticker">{t("factory-stock.sticker3197")}</option>
          <option value="a4">{t("factory-stock.a410LabelsPer")}</option>
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox
          checked={printing.includePrice}
          disabled={busy}
          onCheckedChange={(checked) => printing.setIncludePrice(checked === true)}
        />
        {t("factory-stock.includeSellingPrice")}
      </label>
    </div>
  );
}

function PrintSelectedButton({
  busy,
  selected,
  printing,
}: {
  busy: boolean;
  selected: Props["selected"];
  printing: Props["printing"];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      className="min-h-11"
      disabled={busy || !selected.length || selected.length > MAX_REF_SAC_LABELS}
      onClick={() => printing.prepare({ selection: "selected", references: selected })}
    >
      {tNode("factory-stock.printSelected", { count: selected.length })}
    </Button>
  );
}

function PrintAllAvailableButton({
  busy,
  availableCount,
  printing,
}: {
  busy: boolean;
  availableCount: Props["availableCount"];
  printing: Props["printing"];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      variant="outline"
      className="min-h-11"
      disabled={busy || !availableCount || availableCount > MAX_REF_SAC_LABELS}
      onClick={() => printing.prepare({ selection: "all" })}
    >
      {tNode("factory-stock.printAllAvailable", { availableCount })}
    </Button>
  );
}

function PrintLatestBatchButton({
  busy,
  printing,
  latest,
}: {
  busy: boolean;
  printing: Props["printing"];
  latest: Props["latest"];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      variant="outline"
      className="min-h-11"
      disabled={busy}
      onClick={() => printing.prepare({ selection: "selected", references: latest })}
    >
      {tNode("factory-stock.printLatestBatch", { count: latest.length })}
    </Button>
  );
}
