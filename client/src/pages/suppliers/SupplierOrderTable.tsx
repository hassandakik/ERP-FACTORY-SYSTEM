// Extracted from ./SupplierDetailDialogTabsSection.tsx
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExternalLink } from "lucide-react";
import { format } from "date-fns";
import { type SupplierPurchaseOrder } from "./supplierDisplay";
import { useSupplierDetailDialogState } from "./useSupplierDetailDialogState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";

const supplierPoColumns = defineLoadedTableColumns(
  ["container", "importDate", "company", "destination"] as const,
  {
    container: "Container",
    importDate: "Import Date",
    company: "Company",
    destination: "Destination",
  },
  { container: "text", importDate: "date", company: "text", destination: "text" },
  {
    container: (row: SupplierPurchaseOrder) => row.containerNumber || null,
    importDate: (row: SupplierPurchaseOrder) => row.importDate || null,
    company: (row: SupplierPurchaseOrder) => row.companyName || null,
    destination: (row: SupplierPurchaseOrder) => row.destinationCompanyName || "Unassigned",
  }
);

type OrderState = ReturnType<typeof useSupplierDetailDialogState>;
export function useSupplierOrderMenus(
  sortedPOs: OrderState["sortedPOs"],
  supplier: OrderState["supplier"],
  companyFilter: OrderState["companyFilter"],
  destinationFilter: OrderState["destinationFilter"],
  dateFilter: OrderState["dateFilter"]
) {
  return useLoadedTableColumnMenus(
    sortedPOs,
    supplierPoColumns,
    `supplier-pos:${supplier?.id ?? "none"}:${companyFilter}:${destinationFilter}:${dateFilter}`,
    "supplier-pos"
  );
}
export function SupplierOrderTable({
  poHeaders,
  sortedPOs,
  onPOClick,
  onContainerClick,
  formatAmount,
  grandTotal,
}: Pick<OrderState, "sortedPOs" | "onPOClick" | "onContainerClick" | "formatAmount" | "grandTotal"> & {
  poHeaders: ReturnType<typeof useSupplierOrderMenus>;
}) {
  const displayedPOs = poHeaders.filteredRows;
  return (
    <div className="space-y-2">
      {poHeaders.active && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Showing {displayedPOs.length} of {sortedPOs.length} purchase orders. Grand Total remains the full selected
            supplier scope.
          </span>
          <button type="button" className="underline" onClick={poHeaders.clear}>
            Clear column filters
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-1 sm:hidden" aria-label="Supplier purchase order column filters">
        {supplierPoColumns.fields.map((field) => poHeaders.render(field, "mobile"))}
      </div>
      <Table mobileLayout="cards" data-mobile-card-density="compact" wrapperClassName="max-h-[calc(90vh-340px)]">
        <TableHeader>
          <TableRow className="bg-muted/40 hover:bg-muted/40">
            <TableHead className="h-9 text-xs font-semibold">
              <span className="sm:hidden">Container</span>
              <span className="hidden sm:inline">{poHeaders.render("container", "desktop")}</span>
            </TableHead>
            <TableHead className="h-9 text-xs font-semibold">
              <span className="sm:hidden">Import Date</span>
              <span className="hidden sm:inline">{poHeaders.render("importDate", "desktop")}</span>
            </TableHead>
            <TableHead className="h-9 text-xs font-semibold">
              <span className="sm:hidden">Company</span>
              <span className="hidden sm:inline">{poHeaders.render("company", "desktop")}</span>
            </TableHead>
            <TableHead className="h-9 text-xs font-semibold">
              <span className="sm:hidden">Destination</span>
              <span className="hidden sm:inline">{poHeaders.render("destination", "desktop")}</span>
            </TableHead>
            <TableHead className="h-9 text-xs font-semibold text-end">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {displayedPOs.map((po, idx: number) => (
            <TableRow key={po.id} className="text-sm cursor-pointer" onClick={() => onPOClick(po)}>
              <TableCell className="py-3">
                {po.containerId ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onContainerClick(po);
                    }}
                    className="flex items-center gap-1.5 font-mono font-semibold text-primary hover:underline"
                    data-testid={`link-po-container-${idx}`}
                  >
                    {po.containerNumber || "-"}
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </button>
                ) : (
                  <span className="font-mono font-semibold">{po.containerNumber || "-"}</span>
                )}
              </TableCell>
              <TableCell className="py-3 font-mono text-sm text-muted-foreground">
                {po.importDate ? format(new Date(po.importDate), "dd MMM yyyy") : "-"}
              </TableCell>
              <TableCell className="py-3">
                <Badge variant="secondary" className="text-xs">
                  {po.companyName}
                </Badge>
              </TableCell>
              <TableCell className="py-3 text-sm">{po.destinationCompanyName || "Unassigned"}</TableCell>
              <TableCell className="py-3 text-end font-mono font-semibold">{formatAmount(po.totalAmount)}</TableCell>
            </TableRow>
          ))}
          {displayedPOs.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                No purchase orders match these column rules.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="flex justify-end">
        <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-4 py-2 text-sm">
          <span className="text-muted-foreground">
            {sortedPOs.length} PO{sortedPOs.length === 1 ? "" : "s"} · Grand Total
          </span>
          <span className="font-mono font-semibold">{formatAmount(grandTotal)}</span>
        </div>
      </div>
    </div>
  );
}
