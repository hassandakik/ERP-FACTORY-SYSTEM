import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadSupplierTemplate } from "./retailSupplierImportSpreadsheet";
import type { useRetailSupplierImportDialogState } from "./useRetailSupplierImportDialogState";

export function RetailSupplierImportFileUploads({
  toast, importKey, handleSpreadsheet, busy, fileError, fileName,
}: {
  toast: ReturnType<typeof useRetailSupplierImportDialogState>["toast"];
  importKey: string;
  handleSpreadsheet: (file?: File) => Promise<void>;
  busy: boolean;
  fileError: string;
  fileName: string;
}) {
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">
        Enter category, brand, size, color, quantity, cost and selling price. Item names and new barcodes are generated automatically.
      </p>
      <Button type="button" variant="outline" size="sm"
        onClick={() => downloadSupplierTemplate().catch((error) => toast({
          title: "Template download failed",
          description: error instanceof Error ? error.message : String(error),
          variant: "destructive",
        }))}>
        <FileSpreadsheet className="mr-2 h-4 w-4" /> Download template
      </Button>
      <div className="space-y-1.5">
        <Label htmlFor="retail-supplier-excel">Upload Excel / CSV *</Label>
        <Input key={importKey} id="retail-supplier-excel" type="file" accept=".xlsx,.csv"
          onChange={(event) => void handleSpreadsheet(event.target.files?.[0])} disabled={busy} />
        {fileName && <p className="text-xs text-muted-foreground" role="status">{fileName}</p>}
      </div>
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
    </div>
  );
}
