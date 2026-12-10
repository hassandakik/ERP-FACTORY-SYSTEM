// Extracted from ./FactoryStockQueryWorkspace.tsx
import { Button } from "@/components/ui/button";
import { ArrowRight, Boxes, MapPin, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { cell, fmt, money } from "./useFactoryStockQueryWorkspaceState";
import {
  FactoryStockQueryWorkspaceSection,
  FactoryStockQuerySalesTrendChart,
  FactoryStockQuerySalesTable,
  FactoryStockQueryKpiCards,
} from "./FactoryStockQueryWorkspaceSection";
import type { useFactoryStockQueryWorkspaceState } from "./useFactoryStockQueryWorkspaceState";
import type { Product } from "@/pages/factory/useFactoryStockQueryWorkspaceState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { DisplayColumn } from "@/pages/factory/useFactoryStockQueryWorkspaceState";
import { activationProps } from "@/lib/keyboardActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function FactoryStockQuerySalesPanel({
  sales,
  totalBales,
  totalSalesValue,
  totalSold,
  totalSoldKg,
  totalStock,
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
  dateDisplay,
  data,
  selected,
  navigate,
  maxTrend,
  trend,
  itemSales,
}: {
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
}) {
  return (
    <>
      <FactoryStockQueryKpiCards
        sales={sales}
        totalBales={totalBales}
        totalSalesValue={totalSalesValue}
        totalSold={totalSold}
        totalSoldKg={totalSoldKg}
        totalStock={totalStock}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <FactoryStockQueryWorkspaceSection
          displayedProducts={displayedProducts}
          from={from}
          mhd={mhd}
          products={products}
          search={search}
          selectedId={selectedId}
          setSearch={setSearch}
          setSelectedId={setSelectedId}
          setSort={setSort}
          setVisible={setVisible}
          sort={sort}
          to={to}
          visible={visible}
        />

        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b factory-brand-gradient p-3.5 text-white">
            <ShoppingCart className="h-5 w-5" />
            <h2 className="font-semibold">Finalized Sales (by item)</h2>
            <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">{sales.length} rows</span>
          </div>
          <p className="border-b px-3 py-2 text-xs text-muted-foreground">
            Customer name, actual scanned-bale selling price, quantity, date and total. Select an item on the left to
            inspect it below.
          </p>
          <div
            className="max-h-[482px] overflow-auto max-sm:max-h-none max-sm:overflow-visible"
            data-horizontal-scroll="true"
          >
            <MobileCardsTable className="w-full min-w-[700px] text-left">
              <thead className="sticky top-0 z-10 bg-muted text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className={cell}>Date</th>
                  <th className={cell}>Customer</th>
                  <th className={cell}>Product</th>
                  <th className={cell + " text-right"}>Qty</th>
                  <th className={cell + " text-right"}>Price/bale</th>
                  <th className={cell + " text-right"}>Total</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr
                    key={`${s.orderId}-${s.productId}`}
                    className="cursor-pointer border-t hover:bg-muted/60"
                    {...activationProps(() => setSelectedId(s.productId), { role: null })}
                  >
                    <td className={cell}>{dateDisplay(s.date)}</td>
                    <td className={cell + " font-medium"}>{s.customerName}</td>
                    <td className={cell}>{data.products.find((p) => p.id === s.productId)?.name ?? "—"}</td>
                    <td className={cell + " text-right tabular-nums"}>{fmt(s.qty)}</td>
                    <td className={cell + " text-right tabular-nums"}>{money(s.pricePerBale)}</td>
                    <td className={cell + " text-right font-semibold tabular-nums"}>{money(s.total)}</td>
                  </tr>
                ))}
                {!sales.length && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">
                      No finalized sales in these filters.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 border-t bg-muted font-semibold">
                <tr>
                  <td colSpan={3} className={cell}>
                    Filtered total
                  </td>
                  <td className={cell + " text-right"}>{fmt(totalSold)}</td>
                  <td />
                  <td className={cell + " text-right"}>{money(totalSalesValue)}</td>
                </tr>
              </tfoot>
            </MobileCardsTable>
          </div>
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
                <h2 className="text-lg font-bold">{mhd.nameFor(selected.code, selected.name)}</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {selected.code} · {selected.categoryName}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate(`/factory/stock-query/${selected.id}`)}>
              Full product history <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </div>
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
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <MapPin className="h-4 w-4" /> In-hand by location
              </h3>
              <div className="overflow-auto rounded-xl border">
                <MobileCardsTable className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className={cell + " text-left"}>Location</th>
                      <th className={cell + " text-right"}>Bales</th>
                      <th className={cell + " text-right"}>KG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.locations.map((l) => (
                      <tr key={l.id ?? "unassigned"} className="border-t">
                        <td className={cell}>{l.name}</td>
                        <td className={cell + " text-right"}>{fmt(l.bales)}</td>
                        <td className={cell + " text-right"}>{fmt(l.kg)}</td>
                      </tr>
                    ))}
                    {!selected.locations.length && (
                      <tr>
                        <td colSpan={3} className="p-5 text-center text-muted-foreground">
                          No available inventory
                        </td>
                      </tr>
                    )}
                  </tbody>
                </MobileCardsTable>
              </div>
            </div>
            <FactoryStockQuerySalesTrendChart maxTrend={maxTrend} trend={trend} />
          </div>
          <FactoryStockQuerySalesTable dateDisplay={dateDisplay} itemSales={itemSales} />
        </section>
      )}
    </>
  );
}
