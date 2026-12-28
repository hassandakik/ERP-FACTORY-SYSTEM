import type { DataTableColumn } from "@/components/ui/data-table";
import { FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
import { formatQuantity } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

interface ScannedBale {
  baleReference: string;
  articleCode?: string | null;
  productName?: string | null;
  weightKg?: string | null;
}

/** Reference, article, product and weight of a loaded bale, with the weight added up. */
export const SCANNED_BALE_COLUMNS: DataTableColumn<ScannedBale>[] = [
  {
    id: "reference",
    header: <FactoryLoadingMessage k="factory-loading.reference" />,
    className: "font-mono text-sm",
    cell: (b) => b.baleReference,
  },
  {
    id: "article",
    header: <FactoryLoadingMessage k="factory-loading.article" />,
    className: "text-xs",
    cell: (b) => b.articleCode || "—",
  },
  {
    id: "product",
    header: <FactoryLoadingMessage k="factory-loading.product" />,
    className: "text-xs text-muted-foreground",
    cell: (b) => b.productName || "—",
  },
  {
    id: "weightKg",
    header: <FactoryLoadingMessage k="factory-loading.weightKg" />,
    numeric: true,
    className: "text-sm font-mono",
    cell: (b) => parseFloat(b.weightKg || "0").toFixed(3),
    total: (rows) =>
      formatQuantity(
        sumRows(rows, (b) => b.weightKg),
        3,
        3
      ),
  },
];
