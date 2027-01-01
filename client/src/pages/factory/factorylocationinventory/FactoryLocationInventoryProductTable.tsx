// Extracted from ./FactoryLocationInventoryProductView.tsx
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { PrintAllRowsProvider } from "@/components/PrintAllRows";
import { useCardLayout } from "@/hooks/use-card-layout";
import { MOBILE_QUERY } from "@/lib/breakpoints";
import { InventoryTableColumns } from "./components/InventoryTableColumns";
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import { FactoryLocationInventoryProductToolbar } from "./FactoryLocationInventoryProductToolbar";
import { SectionTotalRow } from "./FactoryLocationInventorySectionTotal";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import {
  type Metrics,
  type Renderers,
  type Mhd,
  type InventoryView,
  useOwnedInventoryView,
  sectionTotals,
  noProductsSuffix,
  HeaderFilterChips,
} from "./useOwnedInventoryView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function NarrowedNotice({ view }: { view: InventoryView }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  if (!view.narrowed) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs text-muted-foreground print:hidden">
      <span>
        {tNode("factory-stock.showingProductsExcelExports", { value: view.regular.length + view.special.length })}
      </span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          view.regularHeaders?.clear();
          view.specialHeaders?.clear();
        }}
      >
        {t("factory-stock.clearColumnFilters")}
      </Button>
    </div>
  );
}

function RegularMobileCards({ view }: { view: InventoryView }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { inventory, metrics, regular, renderers } = view;
  return (
    <>
      <DirectoryChunks
        count={regular.length}
        chunkClassName="space-y-3"
        render={(start, end) => regular.slice(start, end).map((prod) => renderers.renderMobileCard(prod))}
      />
      {view.regularHeaders?.active && !regular.length && (
        <p className="text-xs text-muted-foreground">{t("factory-stock.noRegularProductsMatch")}</p>
      )}
      {regular.length > 0 && (
        <div className="inventory-mobile-total rounded-xl border p-3 bg-muted/30" data-testid="text-product-totals">
          <div className="flex items-center justify-between gap-2 font-bold text-sm">
            <span>
              {tNode("factory-stock.totalProductsBales", {
                count: regular.length,
                totalBales: metrics.totalBales.toLocaleString(),
              })}
            </span>
            <span className="font-mono">{inventory.fmt(metrics.totalKg)} KG</span>
          </div>
          {!inventory.hideSellingPrice && (
            <div className="flex justify-between text-sm font-mono font-bold">
              <span>
                {tNode("factory-stock.sell", { totalSellValue: inventory.formatAmount(metrics.totalSellValue) })}
              </span>
              <span>
                {tNode("factory-stock.prod", { totalProdValue: inventory.formatAmount(metrics.totalProdValue) })}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function SpecialMobileCards({ view }: { view: InventoryView }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { inventory, metrics, special, renderers } = view;
  return (
    <>
      <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide pt-2">
        {t("factory-stock.wipersGarbage2")}
      </p>
      <HeaderFilterChips
        headers={view.specialHeaders}
        fields={view.visibleHeaderFields}
        label={t("factory-stock.wipersAndGarbageColumn")}
      />
      {special.map((prod) => renderers.renderMobileCard(prod, "-sp"))}
      {!special.length && <p className="text-xs text-muted-foreground">{t("factory-stock.noWipersOrGarbage")}</p>}
      <div className="rounded-xl border bg-muted p-3" data-testid="text-special-product-totals">
        <div className="flex items-center justify-between gap-2 font-bold text-sm">
          <span>
            {tNode("factory-stock.totalProductsBales2", {
              count: special.length,
              spTotalBales: metrics.spTotalBales.toLocaleString(),
            })}
          </span>
          <span className="font-mono">{inventory.fmt(metrics.spTotalKg)} KG</span>
        </div>
        {!inventory.hideSellingPrice && (
          <div className="text-end text-sm font-mono font-bold">
            {tNode("factory-stock.sell2", { spTotalSellValue: inventory.formatAmount(metrics.spTotalSellValue) })}
          </div>
        )}
      </div>
    </>
  );
}

function InventoryMobileCards({ view }: { view: InventoryView }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { inventory } = view;
  return (
    <div className="md:hidden p-4 space-y-3">
      <HeaderFilterChips
        headers={view.regularHeaders}
        fields={view.visibleHeaderFields}
        label={t("factory-stock.regularInventoryColumnFilters")}
      />
      {!view.hasCandidates ? (
        <div className="text-center py-8 text-muted-foreground" data-testid="text-no-products">
          {tNode("factory-stock.noProductsFound", { noProductsSuffix: noProductsSuffix(inventory, false) })}
        </div>
      ) : (
        <>
          <RegularMobileCards view={view} />
          {view.showSpecialSection && <SpecialMobileCards view={view} />}
        </>
      )}
    </div>
  );
}

/** Only the rows scroll; headings and totals stay in view. Printing shows every row. */
const SCROLL_FRAME =
  "inventory-scroll-frame max-h-(--workspace-table-max-height) w-full overflow-auto overscroll-contain border-y focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring print:max-h-none print:overflow-visible";

function RegularInventoryTable({ view }: { view: InventoryView }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { inventory, metrics, regular, regularHeaders, renderers } = view;
  const empty = !view.hasCandidates || (regularHeaders?.active && !regular.length);
  return (
    <div
      data-horizontal-scroll="true"
      className={SCROLL_FRAME}
      role="region"
      aria-label={t("factory-stock.regularLocationInventoryItems")}
      tabIndex={0}
      data-testid="location-inventory-regular-scroll"
    >
      <MobileCardsTable className="w-full min-w-205 table-fixed border-separate border-spacing-0 text-sm">
        <InventoryTableColumns
          proformaMode={inventory.proformaMode}
          hideSellingPrice={inventory.hideSellingPrice}
          col={metrics.col}
          renderHeader={regularHeaders ? (field) => regularHeaders.render(field, "desktop") : undefined}
        />
        {empty ? (
          <tbody>
            <tr>
              <td
                colSpan={metrics.colSpan}
                className="text-center py-8 text-muted-foreground"
                data-testid="text-no-products-desktop"
              >
                {tNode("factory-stock.noProductsFound", {
                  noProductsSuffix: noProductsSuffix(inventory, !!regularHeaders?.active),
                })}
              </td>
            </tr>
          </tbody>
        ) : (
          <DirectoryChunks
            table
            columns={metrics.colSpan}
            count={regular.length}
            render={(start, end) => regular.slice(start, end).map((prod) => renderers.renderProductRow(prod))}
          />
        )}
        <tfoot>
          {regular.length > 0 && (
            <SectionTotalRow inventory={inventory} metrics={metrics} totals={sectionTotals(view, "regular")} />
          )}
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}

function SpecialInventoryTable({ view }: { view: InventoryView }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { inventory, metrics, special, specialHeaders, renderers } = view;
  return (
    <div className="mt-6">
      <p className="mb-2 flex items-center gap-2 px-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        <Layers className="h-4 w-4 text-primary" /> {t("factory-stock.wipersGarbage2")}
      </p>
      <div
        className={SCROLL_FRAME}
        role="region"
        aria-label={t("factory-stock.wipersAndGarbageInventory")}
        tabIndex={0}
        data-testid="location-inventory-special-scroll"
      >
        <MobileCardsTable className="w-full min-w-205 table-fixed border-separate border-spacing-0 text-sm">
          <InventoryTableColumns
            proformaMode={inventory.proformaMode}
            hideSellingPrice={inventory.hideSellingPrice}
            col={metrics.col}
            renderHeader={specialHeaders ? (field) => specialHeaders.render(field, "desktop") : undefined}
          />
          <DirectoryChunks
            table
            columns={metrics.colSpan}
            count={special.length}
            render={(start, end) => special.slice(start, end).map((prod) => renderers.renderProductRow(prod, "-sp"))}
          />
          {!special.length && (
            <tbody>
              <tr>
                <td colSpan={metrics.colSpan} className="py-8 text-center text-muted-foreground">
                  {t("factory-stock.noWipersOrGarbage")}
                </td>
              </tr>
            </tbody>
          )}
          <tfoot>
            <SectionTotalRow inventory={inventory} metrics={metrics} totals={sectionTotals(view, "special")} />
          </tfoot>
        </MobileCardsTable>
      </div>
    </div>
  );
}

export function FactoryLocationInventoryProductTable({
  inventory,
  metrics: baseMetrics,
  renderers,
  mhd,
  categorySearch,
  setCategorySearch,
  matchingCategoryNames,
}: {
  inventory: FactoryLocationInventoryModel;
  metrics: Metrics;
  renderers: Renderers;
  mhd: Mhd;
  categorySearch: string;
  setCategorySearch: (value: string) => void;
  matchingCategoryNames: string[];
}) {
  const { tNode } = useModuleTranslation(factoryStockCatalog);
  const view: InventoryView = { ...useOwnedInventoryView(inventory, baseMetrics, mhd), renderers };
  // Mount only the layout on screen. A printout always uses the desktop table,
  // which the print document's width selects, with every row mounted.
  const cardLayout = useCardLayout(MOBILE_QUERY);
  const loading = inventory.inventoryLoading || (inventory.proformaMode && inventory.availableLoading);
  return (
    <PrintAllRowsProvider value={inventory.printingAll}>
      <div className="w-full overflow-hidden rounded-xl border bg-card shadow-xs" ref={inventory.printRef}>
        <FactoryLocationInventoryProductToolbar
          inventory={inventory}
          setCategorySearch={setCategorySearch}
          categorySearch={categorySearch}
          matchingCategoryNames={matchingCategoryNames}
          metrics={view.metrics}
        />
        <NarrowedNotice view={view} />
        {loading && (
          <div className="p-4 space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {cardLayout && !inventory.printingAll && !loading && <InventoryMobileCards view={view} />}
        {(!cardLayout || inventory.printingAll) && !loading && (
          <div className="hidden md:block print:block space-y-0 w-full">
            <RegularInventoryTable view={view} />
            {view.showSpecialSection && <SpecialInventoryTable view={view} />}
          </div>
        )}
        {!inventory.inventoryLoading && inventory.filteredProducts.length > 0 && (
          <div className="px-4 py-3 border-t text-xs text-muted-foreground">
            {tNode("factory-stock.showingOfProducts", {
              value: view.narrowed ? view.regular.length + view.special.length : inventory.filteredProducts.length,
              count: inventory.activeInventoryData.length,
            })}
          </div>
        )}
      </div>
    </PrintAllRowsProvider>
  );
}
