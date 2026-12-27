// Extracted from ./BulkStockCorrection.tsx
import { FileDropField } from "@/components/ui/file-drop-field";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";

export function StockCorrectionHeadings() {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <TableHeader>
      <TableRow>
        {[
          t("bulk-stock-correction.date"),
          t("bulk-stock-correction.location"),
          t("bulk-stock-correction.item"),
          t("bulk-stock-correction.produced"),
          t("bulk-stock-correction.qtyToRemove"),
          t("bulk-stock-correction.remaining"),
          t("bulk-stock-correction.originalVoucherStatus"),
        ].map((label) => (
          <TableHead key={label}>{label}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
}

export function CorrectionFilePicker({ busy, loadFile }: { busy: boolean; loadFile: (file: File) => Promise<void> }) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <FileDropField
      aria-label={t("bulk-stock-correction.importExcelCsv")}
      className="basis-full sm:max-w-md sm:basis-auto"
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
