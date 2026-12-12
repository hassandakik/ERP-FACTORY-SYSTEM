import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { History, PackagePlus, MinusCircle, Layers, Container } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface SupplierMixBatchHistoryDialogProps {
  supplierId: number | null;
  supplierName: string;
  open: boolean;
  onClose: () => void;
}

interface RawStockHistoryRow {
  kind: "adjustment" | "batch" | "receipt";
  date: string;
  createdAt: string;
  type: string; // ADD | REMOVE | DEDUCT | USED | RECEIPT
  kg: number;
  usedKg?: number;
  costPerKg: number;
  currencyCode: string;
  notes?: string | null;
  reference?: string | null;
  label: string;
  ref: string;
  batchStatus?: string | null;
  batchId?: number | null;
  adjId?: number | null;
  rawStockId?: number | null;
}

function getKindMeta(row: RawStockHistoryRow) {
  if (row.kind === "receipt") {
    return {
      icon: Container,
      badgeClass:
        "bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800",
      label: "Offload / Receipt",
      sign: "+" as const,
    };
  }
  if (row.kind === "batch") {
    return {
      icon: Layers,
      badgeClass: "bg-success-soft text-success-soft-foreground border-success-soft-border",
      label: row.batchStatus || "Mix Batch",
      sign: "-" as const,
    };
  }
  if (row.type === "ADD") {
    return {
      icon: PackagePlus,
      badgeClass: "bg-success-soft text-success-soft-foreground border-success-soft-border",
      label: "Addition",
      sign: "+" as const,
    };
  }
  return {
    icon: MinusCircle,
    badgeClass: "bg-destructive-soft text-destructive-soft-foreground border-destructive-soft-border",
    label: row.type === "DEDUCT" ? "Deduct from Received" : "Deduction",
    sign: "-" as const,
  };
}

/*
 * /api/factory/raw-stock/history/:supplierId returns every receipt, batch use
 * and adjustment of the supplier (no row limit). Entry, Date, Weight and Type
 * rules narrow the rows; the entry count and the In/Out totals keep the whole
 * history. Cost/kg is a cost and is never a facet.
 */
const historyColumns = defineLoadedTableColumns(
  ["entry", "date", "weight", "type"] as const,
  { entry: "Entry", date: "Date", weight: "Weight (kg)", type: "Type" },
  { entry: "text", date: "date", weight: "number", type: "text" },
  {
    entry: (row: RawStockHistoryRow) => row.ref?.trim() || null,
    date: (row: RawStockHistoryRow) => (row.date ? String(row.date).slice(0, 10) : null),
    weight: (row: RawStockHistoryRow) => (Number.isFinite(row.kg) ? String(row.kg) : null),
    type: (row: RawStockHistoryRow) => getKindMeta(row).label,
  }
);

export function SupplierMixBatchHistoryDialog({
  supplierId,
  supplierName,
  open,
  onClose,
}: SupplierMixBatchHistoryDialogProps) {
  const {
    data: history = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<RawStockHistoryRow[]>({
    queryKey: [`/api/factory/raw-stock/history/${supplierId}`],
    enabled: open && supplierId !== null,
  });

  const historyRules = useToolbarColumnRules(
    history,
    historyColumns,
    `factory-raw-stock-history:${supplierId}`,
    "factory-raw-stock-history",
    "Raw material history"
  );
  const totalIn = history.filter((r) => r.kind === "receipt" || r.type === "ADD").reduce((s, r) => s + (r.kg || 0), 0);
  // Note: DEDUCT adjustments reduce receivedKg directly on the container/receipt record
  // (history-only entry, not a separate movement against the balance) — see
  // rawStockReceiptRoutes.ts's DEDUCT-skip logic. Counting it here too would double-subtract
  // against the already-reduced receipt kg, so only REMOVE and batch usage count as "Out".
  const totalOut = history
    .filter((r) => r.kind === "batch" || r.type === "REMOVE")
    .reduce((s, r) => s + (r.kg || 0), 0);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" />
            Raw Material History — {supplierName}
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-3 text-sm text-muted-foreground flex-wrap">
          <span>
            <span className="font-medium text-foreground">{history.length}</span> total entries
          </span>
          <span className="text-border">|</span>
          <span className="text-success-soft-foreground">
            In (received/added): <span className="font-medium">{formatNumber(totalIn)} kg</span>
          </span>
          <span className="text-border">|</span>
          <span className="text-destructive-soft-foreground">
            Out (used/deducted): <span className="font-medium">{formatNumber(totalOut)} kg</span>
          </span>
        </div>

        {historyRules.controls}
        <div className="flex-1 overflow-y-auto border rounded-md">
          {isLoading ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : isError && history.length === 0 ? (
            <ErrorState
              onAction={() => void refetch()}
              actionLabel="Try again"
              className="min-h-32 rounded-none border-0"
            />
          ) : history.length === 0 ? (
            <EmptyState
              title="No raw material history found for this supplier."
              className="min-h-32 rounded-none border-0"
            />
          ) : (
            <Table mobileLayout="cards">
              <TableHeader className="bg-muted sticky top-0">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="py-3">Entry</TableHead>
                  <TableHead className="py-3">Date</TableHead>
                  <TableHead className="text-end py-3">Weight (kg)</TableHead>
                  <TableHead className="text-end py-3">Cost/kg</TableHead>
                  <TableHead className="py-3">Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historyRules.noMatches && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                      No entries match the column filters.
                    </TableCell>
                  </TableRow>
                )}
                {historyRules.filteredRows.map((row, idx) => {
                  const meta = getKindMeta(row);
                  const Icon = meta.icon;
                  const rowKey = `${row.kind}-${row.adjId ?? row.batchId ?? row.rawStockId ?? idx}`;
                  return (
                    <TableRow key={rowKey} data-testid={`row-raw-stock-history-${rowKey}`}>
                      <TableCell className="py-2.5">
                        <div className="flex flex-col">
                          <span className="font-medium text-sm font-mono">{row.ref}</span>
                          <span className="text-[11px] text-muted-foreground">{row.label}</span>
                          {row.notes && <span className="text-[11px] text-muted-foreground/70">{row.notes}</span>}
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5 text-sm text-muted-foreground">
                        {row.date ? format(new Date(row.date), "dd MMM yyyy") : "—"}
                      </TableCell>
                      <TableCell
                        className={`text-end font-mono text-sm py-2.5 ${
                          meta.sign === "+" ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
                        }`}
                      >
                        {meta.sign}
                        {formatNumber(row.kg)}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm py-2.5 text-muted-foreground">
                        ${(row.costPerKg || 0).toFixed(6)}
                      </TableCell>
                      <TableCell className="py-2.5">
                        <Badge variant="outline" className={`text-[11px] gap-1 ${meta.badgeClass}`}>
                          <Icon className="h-2.5 w-2.5" />
                          {meta.label}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
