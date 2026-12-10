// Extracted from ./ImportTransferExcelDialog.tsx
import { formatNumber } from "@/lib/formatNumber";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle, XCircle } from "lucide-react";
import type { TransferImportValidationResult } from "@/pages/vouchers/stock-transfer-form/transferFormTypes";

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
  return (
    <div className="border rounded-md">
      <div className="p-3 border-b bg-muted/50">
        <p className="font-medium">Preview ({importPreview.items.length} items)</p>
      </div>
      <div className="hidden sm:block max-h-60 overflow-y-auto overflow-x-auto">
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-20 bg-background">
            <TableRow>
              <TableHead className="sticky start-0 bg-muted z-10">Source Location</TableHead>
              <TableHead>Barcode</TableHead>
              <TableHead>Item Name</TableHead>
              <TableHead className="text-end">Quantity</TableHead>
              <TableHead className="text-end">Available</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {importPreview.items.map((item, index: number) => {
              const validation = importValidationResult?.validatedItems?.[index];
              const hasError = validation?.error;
              return (
                <TableRow
                  key={index}
                  className={hasError ? "bg-destructive/10" : ""}
                  data-testid={`import-preview-row-${index}`}
                >
                  <TableCell className="sticky start-0 bg-background z-10">{item.sourceLocation || "-"}</TableCell>
                  <TableCell className="font-mono">{item.barcode}</TableCell>
                  <TableCell>
                    {validation?.stockItemName || <span className="text-muted-foreground italic">Unknown</span>}
                  </TableCell>
                  <TableCell className="text-end">{item.quantity}</TableCell>
                  <TableCell className="text-end">
                    {validation?.currentStock !== undefined ? formatNumber(validation.currentStock) : "-"}
                  </TableCell>
                  <TableCell>
                    {validation ? (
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
                      <span className="text-sm text-muted-foreground">Not validated</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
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
                  {validation?.stockItemName || <span className="text-muted-foreground italic">Unknown</span>}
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
                <span>Source: {item.sourceLocation || "-"}</span>
                <span className="font-mono">Code: {item.barcode}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span>
                  Qty: <span className="font-mono">{item.quantity}</span>
                </span>
                <span>
                  Avail:{" "}
                  <span className="font-mono">
                    {validation?.currentStock !== undefined ? formatNumber(validation.currentStock) : "-"}
                  </span>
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
