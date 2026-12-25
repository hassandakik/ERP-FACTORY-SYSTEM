// Extracted from ./BulkStockCorrection.tsx
import { Input } from "@/components/ui/input";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";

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
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <Input
      aria-label={t("bulk-stock-correction.importExcelCsv")}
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
