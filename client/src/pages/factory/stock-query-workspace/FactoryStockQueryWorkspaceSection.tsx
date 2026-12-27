import { formatNumber } from "@/lib/format";
import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryStockQueryWorkspace.tsx to keep that module under the source-size cap.
import { CalendarDays, ChartNoAxesColumnIncreasing, Package, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { workspaceItemSaleColumns, workspaceProductColumns } from "./factoryStockQueryColumnHeaders";
import {
  money,
  useFactoryStockQueryWorkspaceState,
  type DisplayColumn,
  type Product,
} from "./useFactoryStockQueryWorkspaceState";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import { DataTable } from "@/components/ui/data-table";
import { SearchField } from "@/components/ui/search-field";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
export { FactoryStockQuerySalesTrendChart } from "./FactoryStockQuerySalesTrendChart";

const numberColumn = (id: string, header: string, value: (product: Product) => number) => ({
  id,
  header,
  numeric: true,
  cell: (product: Product) => formatNumber(value(product)),
});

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
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const productRules = useToolbarColumnRules(
    displayedProducts,
    workspaceProductColumns,
    filterScope,
    "factory-stock-query-products",
    t("factory-stock.inventoryInHandColumn")
  );
  // The Inventory in Hand table as shown, honouring the Columns picker.
  const inventoryExportColumns: RowsExportColumn<Product>[] = [
    { header: t("factory-stock.itemProduct"), value: (p) => mhd.nameFor(p.code, p.name) },
    { header: t("factory-stock.code"), value: (p) => p.code },
    ...(visible.category ? [{ header: t("factory-stock.category"), value: (p: Product) => p.categoryName }] : []),
    ...(visible.bales
      ? [{ header: t("factory-stock.bales2"), value: (p: Product) => p.bales, type: "number" as const }]
      : []),
    ...(visible.kg
      ? [{ header: t("factory-stock.inHandKg"), value: (p: Product) => p.kg, type: "number" as const }]
      : []),
    ...(visible.soldBales
      ? [{ header: t("factory-stock.sold"), value: (p: Product) => p.soldBales, type: "number" as const }]
      : []),
    ...(visible.salesValue
      ? [{ header: t("factory-stock.salesValue"), value: (p: Product) => p.salesValue, type: "number" as const }]
      : []),
  ];
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b factory-brand-gradient p-3.5 text-white">
        <Package className="h-5 w-5" />
        <h2 className="font-semibold">{t("factory-stock.inventoryInHandBy")}</h2>
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
          {tNode("factory-stock.items3", { count: products.length })}
        </span>
        {renderFactoryStockQueryInventoryInHand(displayedProducts, inventoryExportColumns, from, to)}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <SearchField
          wrapperClassName="min-w-[190px] flex-1"
          placeholder={t("factory-stock.searchItemOrCode")}
          value={search}
          onValueChange={setSearch}
          data-testid="input-stock-search"
        />
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="h-10 w-auto rounded-lg shadow-sm" aria-label={t("factory-stock.sortProducts")}>
            <SelectValue />
          </SelectTrigger>
          {renderSelectContent()}
        </Select>
        <details className="relative">
          <summary className="cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold">
            {t("factory-stock.columns")}
          </summary>
          <SoldBalesSection visible={visible} setVisible={setVisible} />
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
            header: t("factory-stock.itemProduct"),
            cell: (p) => (
              <>
                <span className="block font-medium">{mhd.nameFor(p.code, p.name)}</span>
                <span className="font-mono text-xs text-muted-foreground">{p.code}</span>
              </>
            ),
          },
          visible.category && {
            id: "category",
            header: t("factory-stock.category"),
            cell: (p) => <span className="rounded-md bg-muted px-2 py-1 text-xs">{p.categoryName}</span>,
          },
          visible.bales && numberColumn("bales", t("factory-stock.bales2"), (p) => p.bales),
          visible.kg && { ...numberColumn("kg", t("factory-stock.inHandKg"), (p) => p.kg), className: "font-semibold" },
          visible.soldBales && numberColumn("sold", t("factory-stock.sold"), (p) => p.soldBales),
          visible.salesValue && {
            id: "salesValue",
            header: t("factory-stock.salesValue"),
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
        emptyMessage={productRules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noItemsMatchThese")}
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
      title={factoryStockText("factory-stock.factoryStockQueryInventory")}
      sheetName={factoryStockText("factory-stock.inventoryInHand")}
      rows={displayedProducts}
      columns={inventoryExportColumns}
      period={{ from: from || null, to: to || null }}
      resource="factory.bales"
      variant="secondary"
      className="ms-auto"
    />
  );
}

function renderSelectContent() {
  return (
    <SelectContent>
      <SelectItem value="name">
        <FactoryStockMessage k="factory-stock.nameAZ" />
      </SelectItem>
      <SelectItem value="stock">
        <FactoryStockMessage k="factory-stock.mostStock" />
      </SelectItem>
      <SelectItem value="sold">
        <FactoryStockMessage k="factory-stock.mostSold" />
      </SelectItem>
      <SelectItem value="sales">
        <FactoryStockMessage k="factory-stock.highestSalesValue" />
      </SelectItem>
    </SelectContent>
  );
}

export function FactoryStockQuerySalesTable({
  dateDisplay,
  itemSales,
  filterScope,
}: Pick<ReturnType<typeof useFactoryStockQueryWorkspaceState>, "dateDisplay" | "itemSales"> & { filterScope: string }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const itemRules = useToolbarColumnRules(
    itemSales,
    workspaceItemSaleColumns,
    filterScope,
    "factory-stock-query-item-sales",
    t("factory-stock.itemSalesColumnFilters")
  );
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="h-4 w-4" /> {t("factory-stock.salesDetailsForThis")}
      </h3>
      {itemRules.controls}
      <DataTable
        maxHeight="18rem"
        minimumWidth="680px"
        wrapperClassName="rounded-xl"
        columns={[
          { id: "date", header: t("factory-stock.date"), cell: (s) => dateDisplay(s.date) },
          { id: "customer", header: t("factory-stock.customer"), cell: (s) => s.customerName },
          { id: "invoice", header: t("factory-stock.invoice"), className: "font-mono", cell: (s) => s.invoiceNumber },
          { id: "qty", header: t("factory-stock.qty"), numeric: true, cell: (s) => formatNumber(s.qty) },
          { id: "price", header: t("factory-stock.priceBale"), numeric: true, cell: (s) => money(s.pricePerBale) },
          {
            id: "total",
            header: t("factory-stock.total2"),
            numeric: true,
            className: "font-semibold",
            cell: (s) => money(s.total),
          },
        ]}
        rows={itemRules.filteredRows}
        rowKey={(s) => s.orderId}
        emptyMessage={itemRules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noFinalizedSales")}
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
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        {
          title: t("factory-stock.inventoryInHand2"),
          value: factoryStockText("factory-stock.kg15", { totalStock: formatNumber(totalStock) }),
          sub: t("factory-stock.availableBales", { fmt: String(formatNumber(totalBales)) }),
          icon: Warehouse,
          tone: "blue",
        },
        {
          title: t("factory-stock.soldQuantity"),
          value: factoryStockText("factory-stock.bales3", { totalSold: formatNumber(totalSold) }),
          sub: t("factory-stock.kgFinalized", { fmt: String(formatNumber(totalSoldKg)) }),
          icon: ShoppingCart,
          tone: "green",
        },
        {
          title: t("factory-stock.salesValue"),
          value: money(totalSalesValue),
          sub: factoryStockText("factory-stock.productOrderRows", { count: formatNumber(sales.length) }),
          icon: TrendingUp,
          tone: "indigo",
        },
        {
          title: t("factory-stock.avgSellingPrice"),
          value: money(totalSoldKg ? totalSalesValue / totalSoldKg : 0) + "/kg",
          sub: t("factory-stock.perBale", { money: String(money(totalSold ? totalSalesValue / totalSold : 0)) }),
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

function SoldBalesSection({
  visible,
  setVisible,
}: {
  visible: Record<DisplayColumn, boolean>;
  setVisible: Dispatch<SetStateAction<Record<DisplayColumn, boolean>>>;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="absolute end-0 top-11 z-20 min-w-44 space-y-2 rounded-xl border bg-popover p-3 shadow-xl">
      {(["category", "bales", "kg", "soldBales", "salesValue"] as DisplayColumn[]).map((key) => (
        <label key={key} className="flex items-center gap-2 text-xs capitalize">
          <input
            type="checkbox"
            checked={visible[key]}
            onChange={(e) => setVisible((v) => ({ ...v, [key]: e.target.checked }))}
          />
          {key === "soldBales"
            ? t("factory-stock.soldBales")
            : key === "salesValue"
              ? t("factory-stock.salesValue")
              : key === "kg"
                ? t("factory-stock.stockKg")
                : key}
        </label>
      ))}
    </div>
  );
}
