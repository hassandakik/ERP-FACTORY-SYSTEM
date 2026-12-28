// Extracted from ./ImportTransferExcelDialog.tsx
import type {
  ValidatedTransferImportItem,
  TransferImportValidationResult,
} from "@/pages/vouchers/stock-transfer-form/transferFormTypes";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DataTable } from "@/components/ui/data-table";

import { CheckCircle, XCircle } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, VouchersMessage, vouchersText } from "@/i18n/catalog/vouchers";
import { sumRows } from "@/lib/sumRows";

type ImportTransferPreviewRow = {
  item: { rowNum: number; barcode: string; quantity: number; sourceLocation?: string };
  validation: ValidatedTransferImportItem | undefined;
  hasError: string | undefined;
};

const IMPORT_TRANSFER_PREVIEW_TABLE_COLUMNS: DataTableColumn<ImportTransferPreviewRow>[] = [
  {
    id: "sourceLocation",
    get header() {
      return vouchersText("vouchers.sourceLocation2");
    },
    headerClassName: "sticky start-0 bg-muted z-10",
    className: "sticky start-0 bg-background z-10",
    cell: ({ item }) => item.sourceLocation || "-",
  },
  {
    id: "barcode",
    get header() {
      return vouchersText("vouchers.barcode");
    },
    className: "font-mono",
    cell: ({ item }) => item.barcode,
  },
  {
    id: "itemName",
    get header() {
      return vouchersText("vouchers.itemName");
    },
    cell: ({ validation }) =>
      validation?.stockItemName || (
        <span className="text-muted-foreground italic">
          <VouchersMessage k="vouchers.unknown" />
        </span>
      ),
  },
  {
    id: "quantity",
    get header() {
      return vouchersText("vouchers.quantity");
    },
    align: "end",
    cell: ({ item }) => item.quantity,
    total: (rows) => formatNumber(sumRows(rows, ({ item }) => item.quantity)),
  },
  {
    id: "available",
    get header() {
      return vouchersText("vouchers.available");
    },
    align: "end",
    cell: ({ validation }) => (validation?.currentStock !== undefined ? formatNumber(validation.currentStock) : "-"),
  },
  {
    id: "status",
    get header() {
      return vouchersText("vouchers.status");
    },
    cell: ({ validation, hasError }) =>
      validation ? (
        hasError ? (
          <div className="flex items-center gap-1 text-destructive">
            <XCircle className="h-4 w-4" />
            <span className="text-sm">{validation.error}</span>
          </div>
        ) : (
          <div className="flex items-center gap-1 text-success-soft-foreground">
            <CheckCircle className="h-4 w-4" />
            <span className="text-sm">OK</span>
          </div>
        )
      ) : (
        <span className="text-sm text-muted-foreground">
          <VouchersMessage k="vouchers.notValidated" />
        </span>
      ),
  },
];

export function ImportTransferPreviewTable({
  importPreview,
  importValidationResult,
}: {
  importPreview: {
    items: { rowNum: number; barcode: string; quantity: number; sourceLocation?: string }[];
    totalItems?: number;
    fileName?: string;
  };
  importValidationResult: TransferImportValidationResult | null;
}) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="border rounded-md">
      <div className="p-3 border-b bg-muted/50">
        <p className="font-medium">{tNode("vouchers.previewItems", { count: importPreview.items.length })}</p>
      </div>
      <div className="hidden sm:block max-h-60 overflow-y-auto overflow-x-auto">
        <DataTable
          columns={IMPORT_TRANSFER_PREVIEW_TABLE_COLUMNS}
          rows={importPreview.items.map((item, index: number) => {
            const validation = importValidationResult?.validatedItems?.[index];
            const hasError = validation?.error;
            return { item, validation, hasError };
          })}
          rowKey={(_item, index) => index}
          rowProps={({ hasError }, index) => ({
            className: hasError ? "bg-destructive/10" : "",
            "data-testid": `import-preview-row-${index}`,
          })}
        />
      </div>
      <div className="sm:hidden max-h-60 overflow-y-auto p-2 space-y-2">
        {importPreview.items.map((item, index: number) => {
          const validation = importValidationResult?.validatedItems?.[index];
          const hasError = validation?.error;
          return (
            <div
              key={index}
              className={cn(
                "p-3 rounded-md border text-sm space-y-1",
                hasError ? "bg-destructive/10 border-destructive/30" : "bg-background"
              )}
              data-testid={`import-preview-card-${index}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate">
                  {validation?.stockItemName || (
                    <span className="text-muted-foreground italic">{t("vouchers.unknown")}</span>
                  )}
                </span>
                {validation ? (
                  hasError ? (
                    <XCircle className="h-4 w-4 text-destructive shrink-0" />
                  ) : (
                    <CheckCircle className="h-4 w-4 text-success-soft-foreground shrink-0" />
                  )
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>{tNode("vouchers.source2", { sourceLocation: item.sourceLocation || "-" })}</span>
                <span className="font-mono">{tNode("vouchers.code", { barcode: item.barcode })}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span>{tNode("vouchers.qty3", { quantity: <span className="font-mono">{item.quantity}</span> })}</span>
                <span>
                  {tNode("vouchers.avail3", {
                    value: (
                      <span className="font-mono">
                        {validation?.currentStock !== undefined ? formatNumber(validation.currentStock) : "-"}
                      </span>
                    ),
                  })}
                </span>
              </div>
              {hasError && <div className="text-xs text-destructive">{validation.error}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
