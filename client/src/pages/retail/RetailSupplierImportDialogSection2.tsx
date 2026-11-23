// Extracted from ./RetailSupplierImportDialogView.tsx
import { FileSpreadsheet, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadSupplierTemplate } from "./retailSupplierImportSpreadsheet";
import type { useRetailSupplierImportDialogState } from "./useRetailSupplierImportDialogState";
import type { RetailSupplierImageArchive } from "@/pages/retail/retailSupplierImageZip";

export function RetailSupplierImportDialogSection2({
  toast,
  importKey,
  handleSpreadsheet,
  busy,
  fileName,
  photoBusy,
  handlePhotoArchive,
  photoArchiveName,
  photoArchive,
  photoError,
  fileError,
}: {
  toast: ReturnType<typeof useRetailSupplierImportDialogState>["toast"];
  importKey: string;
  handleSpreadsheet: (file?: File) => Promise<void>;
  busy: boolean;
  fileName: string;
  photoBusy: boolean;
  handlePhotoArchive: (file?: File) => Promise<void>;
  photoArchiveName: string;
  photoArchive: RetailSupplierImageArchive | null;
  photoError: string;
  fileError: string;
}) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">1. Download the supplier Excel template</h3>
          <p className="text-xs text-muted-foreground">
            One line per product color/size. Cost Price is in the supplier invoice currency; Selling Price is the Retail
            POS price in USD. Keep SKU and Barcode columns formatted as Text to preserve leading zeros.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            downloadSupplierTemplate().catch((error) =>
              toast({
                title: "Template download failed",
                description: error instanceof Error ? error.message : String(error),
                variant: "destructive",
              })
            )
          }
        >
          <FileSpreadsheet className="mr-2 h-4 w-4" /> Download template
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="retail-supplier-excel">2. Upload Excel / CSV *</Label>
          <Input
            key={importKey}
            id="retail-supplier-excel"
            type="file"
            accept=".xlsx,.csv"
            onChange={(event) => void handleSpreadsheet(event.target.files?.[0])}
            disabled={busy}
          />
          {fileName && <p className="text-xs text-muted-foreground">{fileName}</p>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="retail-supplier-photos">3. Product image ZIP (optional)</Label>
          <Input
            key={importKey}
            id="retail-supplier-photos"
            type="file"
            accept=".zip"
            disabled={photoBusy}
            onChange={(event) => void handlePhotoArchive(event.target.files?.[0])}
          />
          <p className="text-xs text-muted-foreground">
            <ImageIcon className="mr-1 inline h-3 w-3" />
            {photoArchiveName
              ? `${photoArchiveName} — ${photoArchive?.imageCount ?? 0} verified images`
              : photoBusy
                ? "Checking picture ZIP…"
                : "Choose ZIP with JPG/PNG/WEBP/GIF files referenced by their filenames in Excel."}
          </p>
          {photoError && (
            <p role="alert" className="text-xs text-destructive">
              {photoError}
            </p>
          )}
        </div>
      </div>
      {fileError && (
        <p role="alert" className="text-sm text-destructive">
          {fileError}
        </p>
      )}
    </div>
  );
}
