// Extracted from ./BulkStockCorrection.tsx
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { validQuantity, type CorrectionInput } from "./bulkStockCorrectionInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";

type Match = {
  voucherId: number;
  voucherNumber: string;
  lineId: number;
  itemCode: string;
  token: string;
  produced: number;
};
export type CorrectionPreview = { match: Match | null; message: string };

/** The pasted rows, the quantity to remove from each and the voucher found for it. */
export function CorrectionRowsTable({
  rows,
  preview,
  disabled,
  onRemoveChange,
}: {
  rows: readonly CorrectionInput[];
  preview: readonly CorrectionPreview[];
  disabled: boolean;
  onRemoveChange: (index: number, remove: string) => void;
}) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <DataTable
      rows={rows}
      rowKey={(_row, index) => index}
      columns={[
        { id: "date", header: t("bulk-stock-correction.date"), cell: (r) => r.date },
        { id: "location", header: t("bulk-stock-correction.location"), cell: (r) => r.location },
        { id: "item", header: t("bulk-stock-correction.item"), phone: "title", cell: (r) => r.name },
        { id: "produced", header: t("bulk-stock-correction.produced"), cell: (r) => r.produced },
        {
          id: "remove",
          header: t("bulk-stock-correction.qtyToRemove"),
          cell: (r, i) => (
            <Input
              type="number"
              min={0}
              max={r.produced}
              step="0.001"
              className="w-28"
              aria-label={t("bulk-stock-correction.quantityToRemoveRowNumber", { number: i + 1 })}
              value={r.remove}
              disabled={disabled}
              onChange={(e) => onRemoveChange(i, e.target.value)}
            />
          ),
        },
        {
          id: "remaining",
          header: t("bulk-stock-correction.remaining"),
          cell: (r) =>
            validQuantity(Number(r.remove)) && Number(r.remove) <= r.produced
              ? Number((r.produced - Number(r.remove)).toFixed(3))
              : t("bulk-stock-correction.invalid"),
        },
        {
          id: "voucher",
          header: t("bulk-stock-correction.originalVoucherStatus"),
          phone: "wide",
          cell: (_r, i) => <CorrectionResult preview={preview[i]} />,
        },
      ]}
    />
  );
}

/** The voucher found for a row, or why none was. */
function CorrectionResult({ preview }: { preview: CorrectionPreview | undefined }) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  if (!preview) return <span className="text-muted-foreground">{t("bulk-stock-correction.notPreviewed")}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant={preview.match ? "success" : "warning"}>
        {preview.match ? t("bulk-stock-correction.found") : t("bulk-stock-correction.noMatch")}
      </Badge>
      <span>{preview.match?.voucherNumber ?? preview.message}</span>
    </span>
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
