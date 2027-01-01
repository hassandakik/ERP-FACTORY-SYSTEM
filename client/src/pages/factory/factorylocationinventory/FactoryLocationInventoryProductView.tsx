import { ErrorText } from "@/components/error-help/ErrorText";
import "./FactoryLocationInventoryRedesign.css";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  MapPin,
  Package,
  Printer,
  ClipboardList,
  X,
  FileSpreadsheet,
  Check,
  Pencil,
  AlertTriangle,
  Weight,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { createFactoryLocationProductRenderers } from "./FactoryLocationInventoryProductRenderers";
import { createFactoryLocationProductMetrics } from "./productMetrics";
import { FactoryLocationInventoryProductFooterDialogs } from "./ProductFooterDialogs";
import { FactoryLocationInventoryProductTable } from "./FactoryLocationInventoryProductTable";
import { BreakdownStatCard, type FactoryLocationInventoryModel } from "./BreakdownStatCard";
import { InventoryValueCards } from "./InventoryValueCards";
import { InventoryProductFilters } from "./InventoryProductFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";
export type { FactoryLocationInventoryModel } from "./BreakdownStatCard";

export function FactoryLocationInventoryProductView({ inventory }: { inventory: FactoryLocationInventoryModel }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const { selectedLocation } = inventory;
  const mhd = useFactoryMhdView();
  const [categorySearch, setCategorySearch] = useState("");
  if (!selectedLocation) return null;

  // ─── View 2: Product table ────────────────────────────────────────────────
  const metrics = createFactoryLocationProductMetrics(inventory);

  const renderers = createFactoryLocationProductRenderers(inventory, mhd.nameFor);
  const matchingCategoryNames = metrics.allCategoryNames.filter((name) =>
    name.toLocaleLowerCase().includes(categorySearch.trim().toLocaleLowerCase())
  );

  const renderInventoryProductFilters = () => (
    <div className="mb-4 flex items-center gap-2 flex-wrap">
      {inventory.editingProformaId && <InventoryProductFilters {...{ inventory }} />}
      <Button variant="outline" size="sm" onClick={inventory.selectAllVisible} data-testid="button-select-all">
        <Check className="h-4 w-4 me-1" /> {t("factory-stock.selectAll2")}
      </Button>
      <Button variant="outline" size="sm" onClick={inventory.deselectAllVisible} data-testid="button-deselect-all">
        <X className="h-4 w-4 me-1" /> {t("factory-stock.deselectAll")}
      </Button>
      {inventory.selections.size > 0 && (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={inventory.applySellingPrices}
            data-testid="button-apply-selling-price"
          >
            {t("factory-stock.applySellPrice")}
          </Button>
        </>
      )}
      <div className="flex items-center gap-1.5 ms-2">
        <ShowSelectedOnlySection inventory={inventory} />
        <label htmlFor="show-selected-only" className="text-sm cursor-pointer select-none">
          {t("factory-stock.selectedOnly")}
        </label>
      </div>
      <Button
        variant={inventory.hideZeroAvailable ? "outline" : "secondary"}
        size="sm"
        onClick={() => inventory.setHideZeroAvailable((v) => !v)}
        data-testid="button-toggle-zero-available"
      >
        {inventory.hideZeroAvailable ? t("factory-stock.show0") : t("factory-stock.hide0")}
      </Button>
      {inventory.selections.size > 0 && (
        <Badge variant="secondary" className="text-sm ms-auto">
          {tNode("factory-stock.items", { size: inventory.selections.size })}{" "}
          {Array.from(inventory.selections.values()).reduce((s, v) => s + v.selectedQty, 0)} {t("factory-stock.bales6")}
        </Badge>
      )}
    </div>
  );
  return (
    <div
      className={`factory-location-inventory inventory-product-view p-4 md:p-6 w-full space-y-5 ${inventory.proformaMode && inventory.selections.size > 0 ? "pb-24" : ""}`}
    >
      {/* Header */}
      <PageHeader
        title={selectedLocation.name}
        onBack={inventory.handleBackToLocations}
        backButtonTestId="breadcrumb-locations"
        meta={
          <>
            <Badge variant="outline" className="text-xs font-medium no-default-active-elevate">
              <MapPin className="h-3 w-3 me-1" />
              {t("factory-stock.locationInventory")}
            </Badge>
            <span className="text-xs text-muted-foreground" data-testid="text-subtitle">
              {inventoryQuantityLabel(inventory)}
            </span>
          </>
        }
      >
        {inventory.canChangeExistingRecords && (
          <Button
            variant="ghost"
            size="icon"
            onClick={(e) => inventory.openRenameDialog(selectedLocation, e)}
            data-testid="button-rename-selected-location"
            title={t("factory-stock.renameLocation")}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}
        {(inventory.proformaMode || inventory.canCreateProforma) && (
          <Button
            variant={inventory.proformaMode ? "destructive" : "outline"}
            size="sm"
            onClick={inventory.toggleProformaMode}
            data-testid="button-toggle-proforma-mode"
          >
            <ClipboardList className="h-4 w-4 me-1.5" />
            {inventory.proformaMode ? t("factory-stock.exitProforma") : t("factory-stock.proformaMode")}
          </Button>
        )}
        <Button
          variant="outline"
          size="icon"
          onClick={() => inventory.handlePrint()}
          data-testid="button-print"
          title={t("factory-stock.print")}
        >
          <Printer className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          onClick={() => {
            const p = new URLSearchParams();
            if (!inventory.proformaMode) p.set("view", "book");
            if (inventory.hideAvgCost) p.set("includeCost", "0");
            if (inventory.hideSellingPrice) p.set("includeSellPrice", "0");
            const qs = p.toString();
            window.open(
              `/api/factory/location-inventory/${selectedLocation.id}/export/excel${qs ? "?" + qs : ""}`,
              "_blank"
            );
          }}
          data-testid="button-export-location-excel"
          aria-label={t("factory-stock.exportFullLocationTo")}
          title={t("factory-stock.exportFullLocationTo")}
        >
          <FileSpreadsheet className="h-4 w-4" />
        </Button>
      </PageHeader>

      {/* KPI cards: each stock quantity shows the combined total and both categories. */}
      {inventoryReady(inventory) && (
        <div className="inventory-kpi-grid grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <BreakdownStatCard
            icon={<Package className="h-4 w-4 text-brand-soft-foreground" />}
            label={t("factory-stock.totalBales")}
            total={(metrics.regularBales + metrics.specialBales).toLocaleString()}
            regular={metrics.regularBales.toLocaleString()}
            special={metrics.specialBales.toLocaleString()}
            unit={t("factory-stock.bales2")}
            accent="bg-brand/10"
          />
          <BreakdownStatCard
            icon={<Weight className="h-4 w-4 text-success-soft-foreground" />}
            label={t("factory-stock.totalKg")}
            total={inventory.fmt(metrics.regularKg + metrics.specialKg)}
            regular={inventory.fmt(metrics.regularKg)}
            special={inventory.fmt(metrics.specialKg)}
            unit="KG"
            accent="bg-success-soft"
          />
          <InventoryValueCards {...{ inventory, metrics }} />
        </div>
      )}

      {/* Proforma advisory — only visible inside proforma mode */}
      {renderProformaNotice(inventory)}
      {/* Proforma controls */}
      {inventory.proformaMode && renderInventoryProductFilters()}

      {/* Main card — toolbar + table */}
      {inventory.bookInventoryError ? (
        <ErrorText className="rounded-md border border-destructive/30 p-4 text-sm" role="alert">
          {t("factory-stock.ownedInventoryCouldNot")}{" "}
          <Button variant="outline" size="sm" onClick={() => void inventory.refetchBookInventory()}>
            {t("factory-stock.retry")}
          </Button>
        </ErrorText>
      ) : (
        <FactoryLocationInventoryProductTable
          inventory={inventory}
          metrics={metrics}
          renderers={renderers}
          mhd={mhd}
          categorySearch={categorySearch}
          setCategorySearch={setCategorySearch}
          matchingCategoryNames={matchingCategoryNames}
        />
      )}

      <FactoryLocationInventoryProductFooterDialogs inventory={inventory} />
    </div>
  );
}

function ShowSelectedOnlySection({ inventory }: { inventory: FactoryLocationInventoryModel }) {
  return (
    <Checkbox
      checked={inventory.showSelectedOnly}
      onCheckedChange={(v) => inventory.setShowSelectedOnly(!!v)}
      id="show-selected-only"
      data-testid="checkbox-show-selected-only"
    />
  );
}

function renderProformaNotice(inventory: { proformaMode: boolean }) {
  return (
    inventory.proformaMode && (
      <div
        className="mb-3 flex items-start gap-2 px-3 py-2.5 rounded-md bg-warning-soft border border-warning-soft-border text-sm text-warning-soft-foreground"
        data-testid="note-proforma-advisory"
      >
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-warning-soft-foreground" />
        <span>
          <FactoryStockMessage
            k="factory-stock.availableQuantitiesShownDo"
            params={{
              span: (
                <span className="font-medium">
                  <FactoryStockMessage k="factory-stock.stockAllocationV5" />
                </span>
              ),
            }}
          />
        </span>
      </div>
    )
  );
}

function inventoryQuantityLabel(inventory: { proformaMode: boolean }) {
  return inventory.proformaMode
    ? factoryStockText("factory-stock.availablePhysicalBales")
    : factoryStockText("factory-stock.ownedBalesInStock");
}

function inventoryReady(inventory: { inventoryLoading: boolean; bookInventoryError: boolean }) {
  return !inventory.inventoryLoading && !inventory.bookInventoryError;
}
