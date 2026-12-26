import { ErrorText } from "@/components/error-help/ErrorText";
import { Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { visibleVariants } from "./RetailCatalogList";
import type { RetailCatalogState as State } from "./RetailCatalogItemParts";
import { CatalogItem } from "./RetailCatalogItem";
import { CatalogTable } from "./RetailCatalogTable";
import { RetailCatalogColumnFilter } from "./RetailCatalogColumnFilter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

function CatalogBulkActions({ state, selectionDisabled }: { state: State; selectionDisabled: boolean }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  return (
    <details className="max-w-full rounded-lg border bg-card px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">
        {tNode("retail.retailInventoryCatalog.bulkActionsSelected", { size: state.selected.size })}
      </summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={selectionDisabled}
          onClick={() =>
            state.toggleVariants(
              state.products.flatMap((p) => visibleVariants(p, state.catalogFilters).map((v) => v.id)),
              true
            )
          }
        >
          {t("retail.retailInventoryCatalog.selectCurrentPage")}
        </Button>
        <Button variant="outline" disabled={selectionDisabled} onClick={() => void state.selectAllMatching()}>
          {state.bulkSelecting ? t("retail.selecting") : t("retail.selectAllMatching")}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("retail.retailInventoryCatalog.printUpTo500SelectedVariants")}
      </p>
    </details>
  );
}

function CatalogPager({ state, page, totalPages }: { state: State; page: number; totalPages: number }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <span className="text-xs text-muted-foreground">
        {totalPages ? t("retail.pageOf", { page, totalPages }) : t("retail.noPages")}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" disabled={state.catalogPending || page <= 1} onClick={() => state.setPage(page - 1)}>
          {t("retail.retailInventoryCatalog.previous")}
        </Button>
        <Button
          variant="outline"
          disabled={state.catalogPending || page >= totalPages}
          onClick={() => state.setPage(page + 1)}
        >
          {t("retail.retailInventoryCatalog.next")}
        </Button>
      </div>
    </div>
  );
}

export function RetailInventoryCatalog({ state, view }: { state: State; view: "grid" | "table" }) {
  const { t } = useModuleTranslation(retailCatalog);
  const page = state.catalogPage?.page ?? state.page;
  const totalPages = state.catalogPage?.totalPages ?? 0;
  const selectionDisabled =
    state.catalogPending || state.catalogFailed || state.bulkSelecting || !state.products.length;
  const renderCatalogTable = () =>
    state.catalogFailed ? (
      <ErrorText role="alert" className="rounded-xl border p-6 text-sm text-destructive">
        {t("retail.retailInventoryCatalog.couldNotLoadProducts")}{" "}
        <Button variant="outline" onClick={state.refreshInventory}>
          {t("retail.retailInventoryCatalog.retry")}
        </Button>
      </ErrorText>
    ) : state.catalogPending && !state.products.length ? (
      <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-48 animate-pulse rounded-xl border bg-muted/40" />
        ))}
        <span className="sr-only">{t("retail.retailInventoryCatalog.loadingProducts")}</span>
      </div>
    ) : !state.products.length ? (
      <div className="rounded-xl border border-dashed p-8 text-center">
        <Package className="mx-auto mb-2 h-7 w-7 text-muted-foreground" />
        <h3 className="font-semibold">{t("retail.retailInventoryCatalog.noMatchingProducts")}</h3>
        <p className="text-sm text-muted-foreground">{t("retail.retailInventoryCatalog.changeOrClearYourFiltersOr")}</p>
      </div>
    ) : (
      <>
        {view === "table" && (
          <div className="hidden lg:block">
            <CatalogTable state={state} />
          </div>
        )}
        <div
          data-retail-price-editor-scope
          className={
            view === "grid"
              ? "grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
              : "grid gap-2 md:grid-cols-2 lg:hidden"
          }
        >
          {state.products.map((product) => (
            <CatalogItem key={product.id} product={product} state={state} view={view} />
          ))}
        </div>
      </>
    );
  return (
    <section
      className="space-y-3"
      aria-label={t("retail.retailInventoryCatalog.inventoryResults")}
      aria-busy={state.catalogPending}
    >
      <div
        className={
          view === "grid" || !state.products.length ? "flex flex-wrap gap-1" : "flex flex-wrap gap-1 lg:hidden"
        }
        aria-label={t("retail.retailInventoryCatalog.productInventoryColumnFilters")}
      >
        {(["product", "variants", "units", "location", "minSellingPrice", "maxSellingPrice"] as const).map((field) => (
          <RetailCatalogColumnFilter key={field} state={state} field={field} surface="mobile" />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("retail.retailInventoryCatalog.products")}</h2>
        <CatalogBulkActions state={state} selectionDisabled={selectionDisabled} />
      </div>
      {state.recordChanges.allowed && (
        <p className="text-xs text-muted-foreground">
          {t("retail.retailInventoryCatalog.editSellingPricesDirectlyMoveBetween")}
        </p>
      )}
      {renderCatalogTable()}
      <CatalogPager state={state} page={page} totalPages={totalPages} />
    </section>
  );
}
