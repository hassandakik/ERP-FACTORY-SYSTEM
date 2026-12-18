import { formatDatePattern as format } from "@/lib/format/dates";
import type { DataTableColumn } from "@/components/ui/data-table";
import { DataTable } from "@/components/ui/data-table";
// Extracted from ./SupplierDetailDialogTabsSection.tsx
import { Badge } from "@/components/ui/badge";
import { ExternalLink } from "lucide-react";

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
      <OrderFilters poHeaders={poHeaders} total={sortedPOs.length} />
      <DataTable
        rows={displayedPOs}
        rowKey={(po) => po.id}
        onRowClick={onPOClick}
        rowProps={() => ({ className: "text-sm cursor-pointer" })}
        wrapperClassName="max-h-[calc(90vh-340px)]"
        emptyMessage="No purchase orders match these column rules."
        columns={[...orderIdentityColumns(poHeaders, onContainerClick), ...orderValueColumns(poHeaders, formatAmount)]}
      />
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
function OrderFilters({ poHeaders, total }: { poHeaders: ReturnType<typeof useSupplierOrderMenus>; total: number }) {
  return (
    <>
      {" "}
      {poHeaders.active && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            Showing {poHeaders.filteredRows.length} of {total} purchase orders. Grand Total remains the full selected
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
    </>
  );
}
function orderIdentityColumns(
  poHeaders: ReturnType<typeof useSupplierOrderMenus>,
  onContainerClick: OrderState["onContainerClick"]
): DataTableColumn<OrderState["sortedPOs"][number]>[] {
  return [
    {
      id: "container",
      header: (
        <>
          <span className="sm:hidden">Container</span>
          <span className="hidden sm:inline">{poHeaders.render("container", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3",
      cell: (po, idx) => (
        <>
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
        </>
      ),
    },
    {
      id: "date",
      header: (
        <>
          <span className="sm:hidden">Import Date</span>
          <span className="hidden sm:inline">{poHeaders.render("importDate", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3 font-mono text-sm text-muted-foreground",
      cell: (po) => <>{po.importDate ? format(new Date(po.importDate), "dd MMM yyyy") : "-"}</>,
    },
  ];
}
function orderValueColumns(
  poHeaders: ReturnType<typeof useSupplierOrderMenus>,
  formatAmount: OrderState["formatAmount"]
): DataTableColumn<OrderState["sortedPOs"][number]>[] {
  return [
    {
      id: "company",
      header: (
        <>
          <span className="sm:hidden">Company</span>
          <span className="hidden sm:inline">{poHeaders.render("company", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3",
      cell: (po) => (
        <>
          <Badge variant="secondary" className="text-xs">
            {po.companyName}
          </Badge>
        </>
      ),
    },
    {
      id: "destination",
      header: (
        <>
          <span className="sm:hidden">Destination</span>
          <span className="hidden sm:inline">{poHeaders.render("destination", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3 text-sm",
      cell: (po) => <>{po.destinationCompanyName || "Unassigned"}</>,
    },
    {
      id: "total",
      header: "Total",
      headerClassName: "h-9 text-xs font-semibold text-end",
      className: "py-3 text-end font-mono font-semibold",
      cell: (po) => <>{formatAmount(po.totalAmount)}</>,
    },
  ];
}
