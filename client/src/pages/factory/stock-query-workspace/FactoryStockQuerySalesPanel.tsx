// Extracted from ./FactoryStockQueryWorkspace.tsx
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { workspaceSaleColumns } from "./factoryStockQueryColumnHeaders";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { ExcelDataTable } from "@/components/ui/data-table-excel";
import { ArrowRight, Boxes, MapPin, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { fmt, money } from "./useFactoryStockQueryWorkspaceState";
import {
  FactoryStockQueryWorkspaceSection,
  FactoryStockQuerySalesTrendChart,
  FactoryStockQuerySalesTable,
  FactoryStockQueryKpiCards,
} from "./FactoryStockQueryWorkspaceSection";
import type { useFactoryStockQueryWorkspaceState } from "./useFactoryStockQueryWorkspaceState";
import type { Product } from "@/pages/factory/stock-query-workspace/useFactoryStockQueryWorkspaceState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DisplayColumn } from "@/pages/factory/stock-query-workspace/useFactoryStockQueryWorkspaceState";

export function FactoryStockQuerySalesPanel(props: {
  sales: ReturnType<typeof useFactoryStockQueryWorkspaceState>["sales"];
  totalBales: number;
  totalSalesValue: number;
  totalSold: number;
  totalSoldKg: number;
  totalStock: number;
  displayedProducts: Product[];
  from: string;
  mhd: ReturnType<typeof useFactoryStockQueryWorkspaceState>["mhd"];
  products: Product[];
  search: string;
  selectedId: number | null;
  setSearch: Dispatch<SetStateAction<string>>;
  setSelectedId: Dispatch<SetStateAction<number | null>>;
  setSort: Dispatch<SetStateAction<string>>;
  setVisible: Dispatch<SetStateAction<Record<DisplayColumn, boolean>>>;
  sort: string;
  to: string;
  visible: Record<DisplayColumn, boolean>;
  dateDisplay: (value: string) => string;
  data: NonNullable<ReturnType<typeof useFactoryStockQueryWorkspaceState>["data"]>;
  selected: Product | null;
  navigate: ReturnType<typeof useFactoryStockQueryWorkspaceState>["navigate"];
  maxTrend: number;
  trend: [string, number][];
  itemSales: ReturnType<typeof useFactoryStockQueryWorkspaceState>["itemSales"];
  filterScope: string;
}) {
  const { selected } = props;
  const productNames = useMemo(() => new Map(props.data.products.map((p) => [p.id, p.name])), [props.data.products]);
  const namedSales = useMemo(
    () => props.sales.map((s) => ({ ...s, productName: productNames.get(s.productId) ?? "" })),
    [props.sales, productNames]
  );
  const saleRules = useToolbarColumnRules(
    namedSales,
    workspaceSaleColumns,
    props.filterScope,
    "factory-stock-query-sales",
    "Sales column filters"
  );
  return (
    <>
      {renderFactoryStockQueryKpiCards({
        sales: props.sales,
        totalBales: props.totalBales,
        totalSalesValue: props.totalSalesValue,
        totalSold: props.totalSold,
        totalSoldKg: props.totalSoldKg,
        totalStock: props.totalStock,
      })}

      <div className="grid gap-4 xl:grid-cols-2">
        <FactoryStockQueryWorkspaceSection
          displayedProducts={props.displayedProducts}
          from={props.from}
          mhd={props.mhd}
          products={props.products}
          search={props.search}
          selectedId={props.selectedId}
          setSearch={props.setSearch}
          setSelectedId={props.setSelectedId}
          setSort={props.setSort}
          setVisible={props.setVisible}
          sort={props.sort}
          to={props.to}
          visible={props.visible}
          filterScope={props.filterScope}
        />

        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b factory-brand-gradient p-3.5 text-white">
            <ShoppingCart className="h-5 w-5" />
            <h2 className="font-semibold">Finalized Sales (by item)</h2>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{props.sales.length} rows</span>
          </div>
          <p className="border-b px-3 py-2 text-xs text-muted-foreground">
            Customer name, actual scanned-bale selling price, quantity, date and total. Select an item on the left to
            inspect it below.
          </p>
          <div className="px-3 pt-2">{saleRules.controls}</div>
          <DataTable
            maxHeight="var(--workspace-table-max-height)"
            minimumWidth="700px"
            wrapperClassName="rounded-none border-0"
            emptyMessage={
              saleRules.noMatches ? "No rows match the column filters" : "No finalized sales in these filters."
            }
            columns={[
              {
                id: "date",
                header: "Date",
                cell: (s) => props.dateDisplay(s.date),
                footer: "Filtered total",
                footerClassName: "font-semibold",
              },
              { id: "customer", header: "Customer", className: "font-medium", cell: (s) => s.customerName },
              {
                id: "product",
                header: "Product",
                cell: (s) => props.data.products.find((p) => p.id === s.productId)?.name ?? "—",
              },
              {
                id: "qty",
                header: "Qty",
                numeric: true,
                cell: (s) => fmt(s.qty),
                footer: fmt(props.totalSold),
                footerClassName: "font-semibold",
              },
              { id: "price", header: "Price/bale", numeric: true, cell: (s) => money(s.pricePerBale) },
              {
                id: "total",
                header: "Total",
                numeric: true,
                className: "font-semibold",
                cell: (s) => money(s.total),
                footer: money(props.totalSalesValue),
                footerClassName: "font-semibold",
              },
            ]}
            rows={saleRules.filteredRows}
            rowKey={(s) => `${s.orderId}-${s.productId}`}
            onRowClick={(s) => props.setSelectedId(s.productId)}
          />
        </section>
      </div>

      {selected && (
        <section
          className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm"
          data-testid="factory-stock-selected-item"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Boxes className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-bold">{props.mhd.nameFor(selected.code, selected.name)}</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {selected.code} · {selected.categoryName}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => props.navigate(`/factory/stock-query/${selected.id}`)}>
              Full product history <ArrowRight className="ms-1.5 h-4 w-4 rtl:-scale-x-100" />
            </Button>
          </div>
          {renderFactoryStockQuerySalesPanelDiv(selected)}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <MapPin className="h-4 w-4" /> In-hand by location
              </h3>
              <ExcelDataTable
                wrapperClassName="rounded-xl"
                emptyMessage="No available inventory"
                filtering={{
                  mode: "loaded",
                  complete: true,
                  scope: JSON.stringify([props.filterScope, selected.id]),
                }}
                columns={[
                  {
                    id: "location",
                    header: "Location",
                    cell: (l) => l.name,
                    excelFilter: { label: "Location", kind: "text", value: (l) => l.name },
                  },
                  {
                    id: "bales",
                    header: "Bales",
                    numeric: true,
                    cell: (l) => fmt(l.bales),
                    excelFilter: { label: "Bales", kind: "number", value: (l) => l.bales },
                  },
                  {
                    id: "kg",
                    header: "KG",
                    numeric: true,
                    cell: (l) => fmt(l.kg),
                    excelFilter: { label: "KG", kind: "number", value: (l) => l.kg },
                  },
                ]}
                rows={selected.locations}
                rowKey={(l) => l.id ?? "unassigned"}
              />
            </div>
            <FactoryStockQuerySalesTrendChart maxTrend={props.maxTrend} trend={props.trend} />
          </div>
          <FactoryStockQuerySalesTable
            dateDisplay={props.dateDisplay}
            itemSales={props.itemSales}
            filterScope={`${props.filterScope}|${selected.id}`}
          />
        </section>
      )}
    </>
  );
}

function renderFactoryStockQueryKpiCards({
  sales,
  totalBales,
  totalSalesValue,
  totalSold,
  totalSoldKg,
  totalStock,
}: {
  sales: import("./useFactoryStockQueryWorkspaceState").Sale[];
  totalBales: number;
  totalSalesValue: number;
  totalSold: number;
  totalSoldKg: number;
  totalStock: number;
}) {
  return (
    <FactoryStockQueryKpiCards
      sales={sales}
      totalBales={totalBales}
      totalSalesValue={totalSalesValue}
      totalSold={totalSold}
      totalSoldKg={totalSoldKg}
      totalStock={totalStock}
    />
  );
}

function renderFactoryStockQuerySalesPanelDiv(selected: Product) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border bg-primary/10 p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Warehouse className="h-4 w-4" /> Current inventory
        </p>
        <p className="mt-1 text-xl font-bold">{fmt(selected.kg)} kg</p>
        <p className="text-xs text-muted-foreground">{fmt(selected.bales)} available bales</p>
      </div>
      <div className="rounded-xl border bg-emerald-50/60 p-3 dark:bg-emerald-950/20">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShoppingCart className="h-4 w-4" /> Sold in selected period
        </p>
        <p className="mt-1 text-xl font-bold">{fmt(selected.soldBales)} bales</p>
        <p className="text-xs text-muted-foreground">{fmt(selected.soldKg)} kg</p>
      </div>
      <div className="rounded-xl border bg-primary/10 p-3">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <TrendingUp className="h-4 w-4" /> Sales total
        </p>
        <p className="mt-1 text-xl font-bold">{money(selected.salesValue)}</p>
        <p className="text-xs text-muted-foreground">
          {money(selected.soldBales ? selected.salesValue / selected.soldBales : 0)} / bale
        </p>
      </div>
    </div>
  );
}
