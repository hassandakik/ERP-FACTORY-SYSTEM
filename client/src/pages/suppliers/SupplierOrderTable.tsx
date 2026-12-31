import { formatDate } from "@/lib/format/dates";
import type { DataTableColumn } from "@/components/ui/data-table";
import { DataTable } from "@/components/ui/data-table";
// Extracted from ./SupplierDetailDialogTabsSection.tsx
import { Badge } from "@/components/ui/badge";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { ExternalLink } from "lucide-react";

import { type SupplierPurchaseOrder } from "./supplierDisplay";
import { useSupplierDetailDialogState } from "./useSupplierDetailDialogState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog, SuppliersMessage, suppliersText } from "@/i18n/catalog/suppliers";

const supplierPoColumns = defineLoadedTableColumns(
  ["container", "importDate", "company", "destination"] as const,
  {
    get container() {
      return suppliersText("suppliers.container");
    },
    get importDate() {
      return suppliersText("suppliers.importDate");
    },
    get company() {
      return suppliersText("suppliers.company");
    },
    get destination() {
      return suppliersText("suppliers.destination");
    },
  },
  { container: "text", importDate: "date", company: "text", destination: "text" },
  {
    container: (row: SupplierPurchaseOrder) => row.containerNumber || null,
    importDate: (row: SupplierPurchaseOrder) => row.importDate || null,
    company: (row: SupplierPurchaseOrder) => row.companyName || null,
    destination: (row: SupplierPurchaseOrder) => row.destinationCompanyName || suppliersText("suppliers.unassigned"),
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
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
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
        emptyMessage={t("suppliers.noPurchaseOrdersMatchRules")}
        columns={[...orderIdentityColumns(poHeaders, onContainerClick), ...orderValueColumns(poHeaders, formatAmount)]}
      />
      <div className="flex justify-end">
        <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-4 py-2 text-sm">
          <span className="text-muted-foreground">{tNode("suppliers.posGrandTotal", { count: sortedPOs.length })}</span>
          <span className="font-mono font-semibold">{formatAmount(grandTotal)}</span>
        </div>
      </div>
    </div>
  );
}
function OrderFilters({ poHeaders, total }: { poHeaders: ReturnType<typeof useSupplierOrderMenus>; total: number }) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  return (
    <>
      {" "}
      {poHeaders.active && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{tNode("suppliers.showingOfPurchaseOrders", { count: poHeaders.filteredRows.length, total })}</span>
          <button type="button" className="underline" onClick={poHeaders.clear}>
            {t("suppliers.clearColumnFilters")}
          </button>
        </div>
      )}
      <PhoneFilterRow className="sm:hidden" aria-label={t("suppliers.supplierPurchaseOrderColumn")}>
        {supplierPoColumns.fields.map((field) => poHeaders.render(field, "mobile"))}
      </PhoneFilterRow>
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
          <span className="sm:hidden">
            <SuppliersMessage k="suppliers.container" />
          </span>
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
          <span className="sm:hidden">
            <SuppliersMessage k="suppliers.importDate" />
          </span>
          <span className="hidden sm:inline">{poHeaders.render("importDate", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3 font-mono text-sm text-muted-foreground",
      cell: (po) => <>{po.importDate ? formatDate(po.importDate) : "-"}</>,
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
          <span className="sm:hidden">
            <SuppliersMessage k="suppliers.company" />
          </span>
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
          <span className="sm:hidden">
            <SuppliersMessage k="suppliers.destination" />
          </span>
          <span className="hidden sm:inline">{poHeaders.render("destination", "desktop")}</span>
        </>
      ),
      headerClassName: "h-9 text-xs font-semibold",
      className: "py-3 text-sm",
      cell: (po) => <>{po.destinationCompanyName || <SuppliersMessage k="suppliers.unassigned" />}</>,
    },
    {
      id: "total",
      header: suppliersText("suppliers.total"),
      headerClassName: "h-9 text-xs font-semibold text-end",
      className: "py-3 text-end font-mono font-semibold",
      cell: (po) => <>{formatAmount(po.totalAmount)}</>,
    },
  ];
}
