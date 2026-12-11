// Extracted from ./FactoryLocationInventoryProductView.tsx
import { useMemo } from "react";
import { Layers } from "lucide-react";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { PrintAllRowsProvider } from "@/components/PrintAllRows";
import { useCardLayout } from "@/hooks/use-card-layout";
import { MOBILE_QUERY } from "@/lib/breakpoints";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import {
  factoryOwnedInventoryFields,
  useFactoryOwnedInventoryHeaders,
} from "./ownedInventoryHeaderFilters";
import { InventoryTableColumns } from "./components/InventoryTableColumns";
import { createFactoryLocationProductMetrics } from "./productMetrics";
import type { FactoryLocationInventoryModel } from "./FactoryLocationInventoryProductView";
import type { createFactoryLocationProductRenderers } from "./FactoryLocationInventoryProductRenderers";
import { FactoryLocationInventoryProductToolbar } from "./FactoryLocationInventoryProductToolbar";
import { SectionTotalRow } from "./FactoryLocationInventorySectionTotal";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

type Metrics = ReturnType<typeof createFactoryLocationProductMetrics>;
type Renderers = ReturnType<typeof createFactoryLocationProductRenderers>;
type Mhd = ReturnType<typeof useFactoryMhdView>;
type Headers = ReturnType<typeof useFactoryOwnedInventoryHeaders>["regularHeaders"];
type HeaderField = (typeof factoryOwnedInventoryFields)[number];

/** Rows, column-filter menus and totals shared by the phone cards and the desktop tables. */
type InventoryView = ReturnType<typeof useOwnedInventoryView> & { renderers: Renderers };

function useOwnedInventoryView(inventory: FactoryLocationInventoryModel, baseMetrics: Metrics, mhd: Mhd) {
  const { col } = baseMetrics;
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const enabled =
    !!companyId &&
    !!inventory.selectedLocation &&
    !inventory.proformaMode &&
    // The zero-stock view adds the catalog's zero-quantity products; rules wait for the whole catalog.
    (!inventory.showZeroStock || inventory.catalogReady) &&
    !inventory.inventoryLoading &&
    !inventory.bookInventoryError;
  // Sorted once per data/view change rather than per layout and per render.
  const sortedRegular = useMemo(
    () => mhd.sortRows(inventory.regularProducts, (prod) => prod.articleCode),
    [mhd, inventory.regularProducts]
  );
  const sortedSpecial = useMemo(
    () => mhd.sortRows(inventory.specialProducts, (prod) => prod.articleCode),
    [mhd, inventory.specialProducts]
  );
  const scope = JSON.stringify([
    companyId,
    inventory.selectedLocation?.id,
    inventory.proformaMode,
    inventory.showZeroStock,
    mhd.mode,
    mhd.revision,
    col("category"),
    col("total_kg"),
  ]);
  const headers = useFactoryOwnedInventoryHeaders({
    enabled,
    regular: sortedRegular,
    special: sortedSpecial,
    nameFor: mhd.nameFor,
    scope,
  });
  const narrowed = !!(headers.regularHeaders?.active || headers.specialHeaders?.active);
  const metrics = narrowed
    ? createFactoryLocationProductMetrics({
        ...inventory,
        regularProducts: headers.regular,
        specialProducts: headers.special,
      })
    : baseMetrics;
  return {
    ...headers,
    inventory,
    metrics,
    narrowed,
    showSpecialSection: headers.special.length > 0 || !!headers.specialHeaders?.active,
    hasCandidates: inventory.regularProducts.length > 0 || inventory.specialProducts.length > 0,
    visibleHeaderFields: factoryOwnedInventoryFields.filter(
      (field) => field === "product" || field === "bales" || col(field)
    ),
  };
}

function sectionTotals(view: InventoryView, section: "regular" | "special") {
  const { metrics } = view;
  if (section === "regular") {
    const { totalBales: bales, totalKg: kg, totalSellValue: sellValue, totalProdValue: prodValue } = metrics;
    return { products: view.regular.length, bales, kg, sellValue, prodValue };
  }
  const { spTotalBales: bales, spTotalKg: kg, spTotalSellValue: sellValue, spTotalProdValue: prodValue } = metrics;
  return { products: view.special.length, bales, kg, sellValue, prodValue };
}

function noProductsSuffix(inventory: FactoryLocationInventoryModel, headersActive: boolean) {
  return headersActive || inventory.productSearch || inventory.categoryFilter.length > 0
    ? " matching your filters"
    : " at this location";
}

function HeaderFilterChips({ headers, fields, label }: { headers: Headers; fields: HeaderField[]; label: string }) {
  if (!headers) return null;
  return (
    <div className="flex flex-wrap gap-1 print:hidden" aria-label={label}>
      {fields.map((field) => (
        <span key={field}>{headers.render(field, "mobile")}</span>
      ))}
    </div>
  );
}

function NarrowedNotice({ view }: { view: InventoryView }) {
  if (!view.narrowed) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs text-muted-foreground print:hidden">
      <span>Showing {view.regular.length + view.special.length} products. Excel exports the full location.</span>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          view.regularHeaders?.clear();
          view.specialHeaders?.clear();
        }}
      >
        Clear column filters
      </Button>
    </div>
  );
}

function RegularMobileCards({ view }: { view: InventoryView }) {
  const { inventory, metrics, regular, renderers } = view;
  return (
    <>
      <DirectoryChunks
        count={regular.length}
        chunkClassName="space-y-3"
        render={(start, end) => regular.slice(start, end).map((prod) => renderers.renderMobileCard(prod))}
      />
      {view.regularHeaders?.active && !regular.length && (
        <p className="text-xs text-muted-foreground">No regular products match the column filters.</p>
      )}
      {regular.length > 0 && (
        <div className="inventory-mobile-total rounded-xl border p-3 bg-muted/30" data-testid="text-product-totals">
          <div className="flex items-center justify-between gap-2 font-bold text-sm">
            <span>
              Total ({regular.length} products, {metrics.totalBales.toLocaleString()} bales)
            </span>
            <span className="font-mono">{inventory.fmt(metrics.totalKg)} KG</span>
          </div>
          {!inventory.hideSellingPrice && (
            <div className="flex justify-between text-sm font-mono font-bold">
              <span>{inventory.formatAmount(metrics.totalSellValue)} sell</span>
              <span>{inventory.formatAmount(metrics.totalProdValue)} prod</span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function SpecialMobileCards({ view }: { view: InventoryView }) {
  const { inventory, metrics, special, renderers } = view;
  return (
    <>
      <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide pt-2">Wipers &amp; Garbage</p>
      <HeaderFilterChips
        headers={view.specialHeaders}
        fields={view.visibleHeaderFields}
        label="Wipers and garbage column filters"
      />
      {special.map((prod) => renderers.renderMobileCard(prod, "-sp"))}
      {!special.length && (
        <p className="text-xs text-muted-foreground">No wipers or garbage match the column filters.</p>
      )}
      <div
        className="inventory-mobile-total rounded-xl border p-3 bg-muted/30"
        data-testid="text-special-product-totals"
      >
        <div className="flex items-center justify-between gap-2 font-bold text-sm">
          <span>
            Total ({special.length} products, {metrics.spTotalBales.toLocaleString()} bales)
          </span>
          <span className="font-mono">{inventory.fmt(metrics.spTotalKg)} KG</span>
        </div>
        {!inventory.hideSellingPrice && (
          <div className="text-end text-sm font-mono font-bold">
            {inventory.formatAmount(metrics.spTotalSellValue)} sell
          </div>
        )}
      </div>
    </>
  );
}

function InventoryMobileCards({ view }: { view: InventoryView }) {
  const { inventory } = view;
  return (
    <div className="md:hidden p-4 space-y-3">
      <HeaderFilterChips
        headers={view.regularHeaders}
        fields={view.visibleHeaderFields}
        label="Regular inventory column filters"
      />
      {!view.hasCandidates ? (
        <div className="text-center py-8 text-muted-foreground" data-testid="text-no-products">
          No products found
          {noProductsSuffix(inventory, false)}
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

function RegularInventoryTable({ view }: { view: InventoryView }) {
  const { inventory, metrics, regular, regularHeaders, renderers } = view;
  const empty = !view.hasCandidates || (regularHeaders?.active && !regular.length);
  return (
    <div
      data-horizontal-scroll="true"
      className="inventory-table-frame inventory-scroll-frame rounded-md border w-full overflow-auto"
      role="region"
      aria-label="Regular location inventory items"
      tabIndex={0}
      data-testid="location-inventory-regular-scroll"
    >
      <MobileCardsTable
        className="inventory-stock-table table-fixed text-sm"
        style={{ minWidth: "820px", width: "100%" }}
      >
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
                No products found
                {noProductsSuffix(inventory, !!regularHeaders?.active)}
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
  const { inventory, metrics, special, specialHeaders, renderers } = view;
  return (
    <div className="mt-6">
      <p className="inventory-special-heading text-sm font-semibold text-muted-foreground mb-2 uppercase tracking-wide">
        <Layers className="inventory-special-icon h-4 w-4" /> Wipers &amp; Garbage
      </p>
      <div
        className="inventory-table-frame inventory-scroll-frame rounded-md border w-full overflow-auto"
        role="region"
        aria-label="Wipers and garbage inventory items"
        tabIndex={0}
        data-testid="location-inventory-special-scroll"
      >
        <MobileCardsTable
          className="inventory-stock-table table-fixed text-sm"
          style={{ minWidth: "820px", width: "100%" }}
        >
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
                  No wipers or garbage match the column filters.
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
  const view: InventoryView = { ...useOwnedInventoryView(inventory, baseMetrics, mhd), renderers };
  // Mount only the layout on screen. A printout always uses the desktop table,
  // which the print document's width selects, with every row mounted.
  const cardLayout = useCardLayout(MOBILE_QUERY);
  const loading = inventory.inventoryLoading || (inventory.proformaMode && inventory.availableLoading);
  return (
    <PrintAllRowsProvider value={inventory.printingAll}>
      <div className="inventory-table-shell rounded-xl border overflow-hidden w-full" ref={inventory.printRef}>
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
          <div className="inventory-table-footer px-4 py-3 border-t text-xs text-muted-foreground">
            Showing {view.narrowed ? view.regular.length + view.special.length : inventory.filteredProducts.length} of{" "}
            {inventory.activeInventoryData.length} products
          </div>
        )}
      </div>
    </PrintAllRowsProvider>
  );
}
