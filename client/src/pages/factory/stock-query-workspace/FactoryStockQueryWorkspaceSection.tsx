// Extracted from ./FactoryStockQueryWorkspace.tsx to keep that module under the source-size cap.
import { CalendarDays, ChartNoAxesColumnIncreasing, Package, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { workspaceItemSaleColumns, workspaceProductColumns } from "./factoryStockQueryColumnHeaders";
import {
  fmt,
  money,
  useFactoryStockQueryWorkspaceState,
  type DisplayColumn,
  type Product,
} from "./useFactoryStockQueryWorkspaceState";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { DataTable } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
export { FactoryStockQuerySalesTrendChart } from "./FactoryStockQuerySalesTrendChart";

export function FactoryStockQueryWorkspaceSection({
  displayedProducts,
  from,
  mhd,
  products,
  search,
  selectedId,
  setSearch,
  setSelectedId,
  setSort,
  setVisible,
  sort,
  to,
  visible,
  filterScope,
}: { filterScope: string } & Pick<
  ReturnType<typeof useFactoryStockQueryWorkspaceState>,
  | "displayedProducts"
  | "from"
  | "mhd"
  | "products"
  | "search"
  | "selectedId"
  | "setSearch"
  | "setSelectedId"
  | "setSort"
  | "setVisible"
  | "sort"
  | "to"
  | "visible"
>) {
  const productRules = useToolbarColumnRules(
    displayedProducts,
    workspaceProductColumns,
    filterScope,
    "factory-stock-query-products",
    "Inventory in hand column filters"
  );
  // The Inventory in Hand table as shown, honouring the Columns picker.
  const inventoryExportColumns: RowsExportColumn<Product>[] = [
    { header: "Item / Product", value: (p) => mhd.nameFor(p.code, p.name) },
    { header: "Code", value: (p) => p.code },
    ...(visible.category ? [{ header: "Category", value: (p: Product) => p.categoryName }] : []),
    ...(visible.bales ? [{ header: "Bales", value: (p: Product) => p.bales, type: "number" as const }] : []),
    ...(visible.kg ? [{ header: "In hand (kg)", value: (p: Product) => p.kg, type: "number" as const }] : []),
    ...(visible.soldBales ? [{ header: "Sold", value: (p: Product) => p.soldBales, type: "number" as const }] : []),
    ...(visible.salesValue
      ? [{ header: "Sales value", value: (p: Product) => p.salesValue, type: "number" as const }]
      : []),
  ];
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b factory-brand-gradient p-3.5 text-white">
        <Package className="h-5 w-5" />
        <h2 className="font-semibold">Inventory in Hand (by item)</h2>
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{products.length} items</span>
        {renderFactoryStockQueryInventoryInHand(displayedProducts, inventoryExportColumns, from, to)}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <SearchField
          wrapperClassName="min-w-[190px] flex-1"
          placeholder="Search item or code..."
          value={search}
          onValueChange={setSearch}
          data-testid="input-stock-search"
        />
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="h-10 w-auto rounded-lg shadow-sm" aria-label="Sort products">
            <SelectValue />
          </SelectTrigger>
          {renderSelectContent()}
        </Select>
        <details className="relative">
          <summary className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold">Columns</summary>
          <div className="absolute end-0 top-11 z-20 min-w-44 space-y-2 rounded-xl border bg-popover p-3 shadow-xl">
            {(["category", "bales", "kg", "soldBales", "salesValue"] as DisplayColumn[]).map((key) => (
              <label key={key} className="flex items-center gap-2 text-xs capitalize">
                <input
                  type="checkbox"
                  checked={visible[key]}
                  onChange={(e) => setVisible((v) => ({ ...v, [key]: e.target.checked }))}
                />
                {key === "soldBales"
                  ? "Sold bales"
                  : key === "salesValue"
                    ? "Sales value"
                    : key === "kg"
                      ? "Stock kg"
                      : key}
              </label>
            ))}
          </div>
        </details>
      </div>
      <div className="px-3 pt-2">{productRules.controls}</div>
      <DataTable
        maxHeight="var(--workspace-table-max-height)"
        minimumWidth="560px"
        wrapperClassName="rounded-none border-x-0 border-b-0"
        columns={[
          {
            id: "item",
            header: "Item / Product",
            cell: (p) => (
              <>
                <span className="block font-medium">{mhd.nameFor(p.code, p.name)}</span>
                <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
              </>
            ),
          },
          visible.category && {
            id: "category",
            header: "Category",
            cell: (p) => <span className="rounded-md bg-muted px-2 py-1 text-xs">{p.categoryName}</span>,
          },
          visible.bales && { id: "bales", header: "Bales", numeric: true, cell: (p) => fmt(p.bales) },
          visible.kg && {
            id: "kg",
            header: "In hand (kg)",
            numeric: true,
            className: "font-semibold",
            cell: (p) => fmt(p.kg),
          },
          visible.soldBales && { id: "sold", header: "Sold", numeric: true, cell: (p) => fmt(p.soldBales) },
          visible.salesValue && {
            id: "salesValue",
            header: "Sales value",
            numeric: true,
            cell: (p) => money(p.salesValue),
          },
        ]}
        rows={productRules.filteredRows}
        rowKey={(p) => p.id}
        onRowClick={(p) => setSelectedId(p.id)}
        isRowSelected={(p) => selectedId === p.id}
        rowProps={(p) => ({
          "data-testid": `row-stock-item-${p.id}`,
          className: selectedId === p.id ? "bg-primary/10" : undefined,
        })}
        emptyMessage={productRules.noMatches ? "No rows match the column filters" : "No items match these filters."}
      />
    </section>
  );
}

function renderFactoryStockQueryInventoryInHand(
  displayedProducts: Product[],
  inventoryExportColumns: RowsExportColumn<Product>[],
  from: string,
  to: string
) {
  return (
    <RowsExportMenu
      title="Factory Stock Query Inventory in Hand"
      sheetName="Inventory in Hand"
      rows={displayedProducts}
      columns={inventoryExportColumns}
      period={{ from: from || null, to: to || null }}
      resource="factory.bales"
      variant="secondary"
      className="ms-auto h-8"
    />
  );
}

function renderSelectContent() {
  return (
    <SelectContent>
      <SelectItem value="name">Name A–Z</SelectItem>
      <SelectItem value="stock">Most stock</SelectItem>
      <SelectItem value="sold">Most sold</SelectItem>
      <SelectItem value="sales">Highest sales value</SelectItem>
    </SelectContent>
  );
}

export function FactoryStockQuerySalesTable({
  dateDisplay,
  itemSales,
  filterScope,
}: Pick<ReturnType<typeof useFactoryStockQueryWorkspaceState>, "dateDisplay" | "itemSales"> & { filterScope: string }) {
  const itemRules = useToolbarColumnRules(
    itemSales,
    workspaceItemSaleColumns,
    filterScope,
    "factory-stock-query-item-sales",
    "Item sales column filters"
  );
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="h-4 w-4" /> Sales details for this item
      </h3>
      {itemRules.controls}
      <DataTable
        maxHeight="18rem"
        minimumWidth="680px"
        wrapperClassName="rounded-xl"
        columns={[
          { id: "date", header: "Date", cell: (s) => dateDisplay(s.date) },
          { id: "customer", header: "Customer", cell: (s) => s.customerName },
          { id: "invoice", header: "Invoice", className: "font-mono", cell: (s) => s.invoiceNumber },
          { id: "qty", header: "Qty", numeric: true, cell: (s) => fmt(s.qty) },
          { id: "price", header: "Price / bale", numeric: true, cell: (s) => money(s.pricePerBale) },
          { id: "total", header: "Total", numeric: true, className: "font-semibold", cell: (s) => money(s.total) },
        ]}
        rows={itemRules.filteredRows}
        rowKey={(s) => s.orderId}
        emptyMessage={itemRules.noMatches ? "No rows match the column filters" : "No finalized sales"}
      />
    </div>
  );
}

export function FactoryStockQueryKpiCards({
  sales,
  totalBales,
  totalSalesValue,
  totalSold,
  totalSoldKg,
  totalStock,
}: Pick<
  ReturnType<typeof useFactoryStockQueryWorkspaceState>,
  "sales" | "totalBales" | "totalSalesValue" | "totalSold" | "totalSoldKg" | "totalStock"
>) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        {
          title: "Inventory in hand",
          value: fmt(totalStock) + " kg",
          sub: fmt(totalBales) + " available bales",
          icon: Warehouse,
          tone: "blue",
        },
        {
          title: "Sold quantity",
          value: fmt(totalSold) + " bales",
          sub: fmt(totalSoldKg) + " kg · finalized",
          icon: ShoppingCart,
          tone: "green",
        },
        {
          title: "Sales value",
          value: money(totalSalesValue),
          sub: fmt(sales.length) + " product/order rows",
          icon: TrendingUp,
          tone: "indigo",
        },
        {
          title: "Avg. selling price",
          value: money(totalSoldKg ? totalSalesValue / totalSoldKg : 0) + "/kg",
          sub: money(totalSold ? totalSalesValue / totalSold : 0) + " per bale",
          icon: ChartNoAxesColumnIncreasing,
          tone: "amber",
        },
      ].map(({ title, value, sub, icon: Icon, tone }) => (
        <div key={title} className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">{title}</p>
            <span
              className={`rounded-lg p-2 ${tone === "green" ? "bg-success-soft text-success-soft-foreground" : tone === "amber" ? "bg-warning-soft text-warning-soft-foreground" : "bg-primary/10 text-primary"}`}
            >
              <Icon className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
        </div>
      ))}
    </div>
  );
}
