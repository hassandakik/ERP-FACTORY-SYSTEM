import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_REF_SAC_LABELS, type RefSacLabelLayout } from "@shared/factoryRefSacLabels";
import { barcodeDataUrl, formatRefSacLabelPrice, formatRefSacWeight } from "./refSacLabelHtml";
import type { useRefSacLabelPrinting } from "./useRefSacLabelPrinting";
import { isZebraMode } from "@/lib/zebraPrint";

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

export function RefSacLabelControls({ printing, selected, latest, visible, availableCount, disabled, onSelectVisible, onClearSelection }: Props) {
  const busy = disabled || printing.pending;
  const job = printing.job;
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (job) previewRef.current?.scrollIntoView({ block: "nearest" });
  }, [job]);
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="REF SAC label printing">
      <div>
        <h3 className="font-semibold">Print REF SAC labels</h3>
        <p className="text-sm text-muted-foreground">Dedicated Code 128 labels. Reprinting never creates another sack.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="space-y-1">
          <span className="block text-sm font-medium">Paper format</span>
          <select className="h-11 rounded-md border border-input bg-background px-3 text-base" disabled={busy}
            value={printing.layout} onChange={(event) => printing.setLayout(event.target.value as RefSacLabelLayout)}>
            <option value="sticker">Sticker — 3 × 1.97 in</option>
            <option value="a4">A4 — 10 labels per sheet</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox checked={printing.includePrice} disabled={busy} onCheckedChange={(checked) => printing.setIncludePrice(checked === true)} />
          Include selling price
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={busy || !visible.length} onClick={onSelectVisible}>Select available on page</Button>
        <Button variant="outline" className="min-h-11" disabled={busy || !selected.length} onClick={onClearSelection}>Clear selection</Button>
        <Button className="min-h-11" disabled={busy || !selected.length || selected.length > MAX_REF_SAC_LABELS}
          onClick={() => printing.prepare({ selection: "selected", references: selected })}>Print selected ({selected.length})</Button>
        <Button variant="outline" className="min-h-11" disabled={busy || !availableCount || availableCount > MAX_REF_SAC_LABELS}
          onClick={() => printing.prepare({ selection: "all" })}>Print all available ({availableCount})</Button>
        {latest.length > 0 && <Button variant="outline" className="min-h-11" disabled={busy}
          onClick={() => printing.prepare({ selection: "selected", references: latest })}>Print latest batch ({latest.length})</Button>}
      </div>
      {(availableCount > MAX_REF_SAC_LABELS || selected.length > MAX_REF_SAC_LABELS) &&
        <p className="text-sm text-muted-foreground">Maximum {MAX_REF_SAC_LABELS} labels per job. Select smaller groups across pages.</p>}
      {printing.pending && <p role="status">Preparing label job…</p>}
      {printing.message && <p role={printing.error ? "alert" : "status"} className="break-words text-sm">{printing.message}</p>}
      {job && (
        <div ref={previewRef} className="space-y-3 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-medium">Preview — {job.labels.length} label(s)</h4>
            <Button variant="ghost" className="min-h-11" disabled={busy} onClick={printing.clear}>Close preview</Button>
          </div>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {job.labels.slice(0, 3).map((label) => (
              <div key={label.referenceNumber} className="min-w-0 max-w-[3in] space-y-1 rounded border bg-white p-3 text-center text-black">
                <p className="truncate text-xs font-bold">{label.companyName}</p>
                <p className="text-lg font-bold">REF SAC</p>
                <p className="break-words text-sm font-semibold">{label.productName}</p>
                <p className="text-xs">{label.articleCode} · {formatRefSacWeight(label.weightKg)} KG{label.price ? " · " + formatRefSacLabelPrice(label.price) : ""}</p>
                <img src={barcodeDataUrl(label.barcodeSvg)} className="mx-auto h-10 w-full" alt={"Barcode " + label.referenceNumber} />
                <p className="font-bold">{label.referenceNumber}</p>
                <p className="text-xs">Master bale {label.masterReference}</p>
              </div>
            ))}
          </div>
          {job.labels.length > 3 && <p className="text-xs text-muted-foreground">Previewing 3 of {job.labels.length} labels. All prepared labels will print.</p>}
          <p className="text-xs text-muted-foreground">Use actual size (100% scale) and turn off print headers and footers. Labels reflect the prepared stock snapshot.</p>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" disabled={busy} onClick={() => void printing.browserPrint()}>Print / Save PDF</Button>
            {job.layout === "sticker" && isZebraMode() && <Button variant="outline" className="min-h-11" disabled={busy} onClick={printing.zebraPrint}>Send to Zebra</Button>}
          </div>
        </div>
      )}
    </section>
  );
}
