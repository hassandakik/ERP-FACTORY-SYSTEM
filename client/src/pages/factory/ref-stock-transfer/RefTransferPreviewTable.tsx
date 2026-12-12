import { Button } from "@/components/ui/button";
import type { ExportRows, RefTransferPreview } from "./refTransferShared";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

const LOST_COLUMNS = ["Last known location", "Status"];

export function RefTransferPreviewTable({
  preview,
  invalidCount,
  busy,
  exportRows,
  onKeepValid,
  onConfirm,
}: {
  preview: RefTransferPreview;
  invalidCount: number;
  busy: boolean;
  exportRows: ExportRows;
  onKeepValid: () => void;
  onConfirm: () => void;
}) {
  const lost = preview.kind === "lost";
  const headings = ["REF code", "Article", "Product", "Kg", ...(lost ? LOST_COLUMNS : []), "Validation"];
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <strong>
          {preview.rows.length - invalidCount} ready · {invalidCount} rejected
        </strong>
        <Button variant="outline" onClick={() => exportRows("REF-validation", preview.rows)}>
          Export validation
        </Button>
        {!!invalidCount && (
          <Button variant="outline" onClick={onKeepValid} disabled={busy}>
            Keep valid codes only
          </Button>
        )}
        <Button disabled={busy || invalidCount > 0 || !preview.rows.length} onClick={onConfirm}>
          {lost ? "Confirm mark as lost" : "Confirm transfer"}
        </Button>
      </div>
      <div className="max-h-80 overflow-auto rounded-md border">
        <MobileCardsTable className="w-full text-start text-sm">
          <thead className="sticky top-0 bg-muted">
            <tr>
              {headings.map((h) => (
                <th className="p-2" key={h}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.rows.slice(0, 500).map((row, i) => (
              <tr key={i} className="border-t">
                <td className="p-2">{row.reference}</td>
                <td className="p-2">{row.articleCode}</td>
                <td className="p-2">{row.productName}</td>
                <td className="p-2">{row.weightKg}</td>
                {lost && (
                  <>
                    <td className="p-2">{row.locationName}</td>
                    <td className="p-2">{row.status}</td>
                  </>
                )}
                <td className={"p-2 " + (row.error ? "text-destructive" : "text-success-soft-foreground")}>{row.error || "Ready"}</td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      </div>
      {preview.rows.length > 500 && (
        <p className="text-sm text-muted-foreground">
          Showing the first 500 codes. Export validation for the full list.
        </p>
      )}
    </section>
  );
}
