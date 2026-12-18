// Extracted from ./BulkStockCorrection.tsx
import { Input } from "@/components/ui/input";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function StockCorrectionHeadings() {
  return (
    <TableHeader>
      <TableRow>
        {["Date", "Location", "Item", "Produced", "Qty to remove", "Remaining", "Original voucher / status"].map(
          (label) => (
            <TableHead key={label}>{label}</TableHead>
          )
        )}
      </TableRow>
    </TableHeader>
  );
}

export function CorrectionFilePicker({ busy, loadFile }: { busy: boolean; loadFile: (file: File) => Promise<void> }) {
  return (
    <Input
      aria-label="Import Excel or CSV"
      className="max-w-xs"
      type="file"
      accept=".xlsx,.csv"
      disabled={busy}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void loadFile(file);
        e.target.value = "";
      }}
    />
  );
}
