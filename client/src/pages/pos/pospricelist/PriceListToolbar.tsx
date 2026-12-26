/**
 * Header controls for the POS Price List page: the title bar with the
 * template/upload/export actions, the All-mode location visibility strip, the
 * search + group filter row and the unpriced-group chips.
 *
 * Split out of POSPriceList.tsx unchanged, including the POS-user gates on
 * editing actions and the fact that toggling "Unpriced" resets the group
 * filter and unhides every group.
 */
import { Download, Eye, EyeOff, FileSpreadsheet, Layers, MapPin, Tag, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import type { PosPriceListModel } from "./usePosPriceListModel";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { voidAsync } from "@/lib/voidAsync";
export { PriceListUnpricedGroups } from "./PriceListUnpricedGroups";

export function PriceListTitleBar({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);

  const { isAllMode, selectedLocation, selectedLocationId, canEdit, masters } = model;
  return (
    <div className="shrink-0 px-0 pt-3 sm:px-4">
      <PageHeader
        title={t("pos.priceListToolbar.priceList")}
        icon={<Tag className="h-4 w-4" />}
        meta={
          isAllMode ? (
            <Badge variant="secondary" className="gap-1 shrink-0">
              <Layers className="w-3 h-3" />
              {t("pos.priceListToolbar.allLocations")}
            </Badge>
          ) : selectedLocation ? (
            <Badge variant="secondary" className="gap-1 shrink-0">
              <MapPin className="w-3 h-3" />
              {selectedLocation.name}
            </Badge>
          ) : null
        }
      >
        {selectedLocationId && isAllMode && canEdit && (
          <Button
            variant="outline"
            size="sm"
            data-testid="button-download-price-template"
            onClick={voidAsync(model.downloadTemplate)}
            disabled={masters.length === 0}
            className="gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t("pos.priceListToolbar.template")}
          </Button>
        )}
        {selectedLocationId && isAllMode && model.canEditPrices && (
          <Button
            variant="outline"
            size="sm"
            data-testid="button-upload-price-list"
            onClick={model.openImportFilePicker}
            className="gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {t("pos.priceListToolbar.upload")}
          </Button>
        )}
        {selectedLocationId && (
          <Button
            variant="outline"
            size="sm"
            data-testid="button-export-price-list"
            onClick={voidAsync(model.exportToExcel)}
            disabled={model.exporting || model.filteredItems.length === 0}
            className="gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {model.exporting ? t("pos.exporting") : t("pos.export")}
          </Button>
        )}
      </PageHeader>
      {isAllMode && model.canEditPrices && (
        <input
          ref={model.importFileRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={voidAsync(model.handleImportFile)}
          aria-label={t("pos.priceListToolbar.priceListSpreadsheet")}
          data-testid="input-import-price-file"
        />
      )}
    </div>
  );
}

export function PriceListLocationVisibility({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);

  const { isAllMode, selectedLocationId, masters, hiddenLocations } = model;
  if (!isAllMode || !selectedLocationId) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 border-b shrink-0">
      <span className="text-xs font-medium text-muted-foreground shrink-0">{t("pos.priceListToolbar.locations")}</span>
      <div className="w-px h-3.5 bg-border shrink-0" />
      <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
        {masters.map((m) => {
          const isHidden = hiddenLocations.has(m.id);
          return (
            <button
              key={m.id}
              data-testid={`chip-location-${m.id}`}
              onClick={() => model.toggleHiddenLocation(m.id)}
              className={cn(
                "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border transition-all",
                isHidden
                  ? "bg-muted/40 text-muted-foreground border-transparent opacity-50"
                  : "bg-muted text-foreground border-transparent hover-elevate"
              )}
            >
              {isHidden ? <EyeOff className="w-3 h-3 me-1 opacity-60" /> : null}
              {m.name}
            </button>
          );
        })}
      </div>
      <div className="flex gap-1 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs px-2 text-muted-foreground"
          onClick={() => model.setHiddenLocations(new Set())}
          data-testid="button-show-all-locations"
        >
          <Eye className="w-3 h-3 me-1" />
          {t("pos.priceListToolbar.showAll")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs px-2 text-muted-foreground"
          onClick={() => model.setHiddenLocations(new Set(masters.map((m) => m.id)))}
          data-testid="button-hide-all-locations"
        >
          <EyeOff className="w-3 h-3 me-1" />
          {t("pos.priceListToolbar.hideAll")}
        </Button>
      </div>
    </div>
  );
}

export function PriceListSearchRow({ model }: { model: PosPriceListModel }) {
  const { t } = useModuleTranslation(posCatalog);
  const {
    selectedLocationId,
    stockGroups,
    showUnpriced,
    canEdit,
    unpricedCount,
    hideZeroQty,
    showZeroQty,
    zeroQtyCount,
  } = model;
  if (!selectedLocationId) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b shrink-0">
      <SearchField
        data-testid="input-price-search"
        wrapperClassName="flex-1 min-w-[180px]"
        className="h-9"
        placeholder={t("pos.priceListToolbar.searchByNameOrCode")}
        value={model.search}
        onValueChange={model.setSearch}
      />
      {!model.isAllMode && (
        <div className="flex shrink-0 items-center gap-2" aria-label={t("pos.priceListToolbar.salesHistoryDateRange")}>
          <span className="hidden lg:inline text-xs text-muted-foreground">
            {t("pos.priceListToolbar.salesPeriod")}
          </span>
          <ReportPeriodFilter
            active={!model.editingItem}
            scopeKey={String(model.selectedLocationId)}
            value={model.salesPeriod}
            onChange={model.setSalesPeriod}
            data-testid="filter-price-list-sales-period"
          />
        </div>
      )}
      {stockGroups.length > 0 && !showUnpriced && (
        <Select value={model.groupFilter} onValueChange={model.setGroupFilter}>
          <SelectTrigger
            data-testid="select-group-filter"
            className="w-40 h-9"
            aria-label={t("pos.priceListToolbar.stockGroup")}
          >
            <SelectValue placeholder={t("pos.priceListToolbar.allGroups")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("pos.priceListToolbar.allGroups")}</SelectItem>
            {stockGroups.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {Boolean(model.posUser) && !model.canEditPrices && (
        <ShowZeroQtyButton model={model} showZeroQty={showZeroQty} zeroQtyCount={zeroQtyCount} />
      )}
      {canEdit && <HideZeroQtyButton hideZeroQty={hideZeroQty} model={model} zeroQtyCount={zeroQtyCount} />}
      {canEdit && <UnpricedButton model={model} showUnpriced={showUnpriced} unpricedCount={unpricedCount} />}
    </div>
  );
}

function ShowZeroQtyButton({
  model,
  showZeroQty,
  zeroQtyCount,
}: {
  model: PosPriceListModel;
  showZeroQty: boolean;
  zeroQtyCount: number;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <button
      type="button"
      data-testid="button-show-zero-qty"
      aria-pressed={showZeroQty}
      onClick={() => model.setShowZeroQty(!showZeroQty)}
      className={cn(
        "inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm font-medium border transition-colors shrink-0",
        showZeroQty
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-muted/60 text-foreground border-transparent hover-elevate"
      )}
    >
      {showZeroQty ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      {showZeroQty ? t("pos.hide0Qty") : t("pos.show0Qty")}
      {zeroQtyCount > 0 && (
        <span
          className={cn(
            "inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-sm text-[11px] font-semibold",
            showZeroQty ? "bg-primary-foreground/20 text-primary-foreground" : "bg-foreground/10 text-foreground"
          )}
        >
          {zeroQtyCount}
        </span>
      )}
    </button>
  );
}

function HideZeroQtyButton({
  hideZeroQty,
  model,
  zeroQtyCount,
}: {
  hideZeroQty: boolean;
  model: PosPriceListModel;
  zeroQtyCount: number;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <button
      data-testid="button-hide-zero-qty"
      onClick={() => model.setHideZeroQty(!hideZeroQty)}
      className={cn(
        "inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm font-medium border transition-colors shrink-0",
        hideZeroQty
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-muted/60 text-foreground border-transparent hover-elevate"
      )}
    >
      <EyeOff className="w-3.5 h-3.5" />
      {t("pos.priceListToolbar.hide0Qty")}
      {zeroQtyCount > 0 && (
        <span
          className={cn(
            "inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-sm text-[11px] font-semibold",
            hideZeroQty ? "bg-primary-foreground/20 text-primary-foreground" : "bg-foreground/10 text-foreground"
          )}
        >
          {zeroQtyCount}
        </span>
      )}
    </button>
  );
}

function UnpricedButton({
  model,
  showUnpriced,
  unpricedCount,
}: {
  model: PosPriceListModel;
  showUnpriced: boolean;
  unpricedCount: number;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <button
      data-testid="button-show-unpriced"
      onClick={model.toggleUnpriced}
      className={cn(
        "inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm font-medium border transition-colors shrink-0",
        showUnpriced
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-muted/60 text-foreground border-transparent hover-elevate"
      )}
    >
      <EyeOff className="w-3.5 h-3.5" />
      {t("pos.priceListToolbar.unpriced")}
      {unpricedCount > 0 && (
        <span
          className={cn(
            "inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-sm text-[11px] font-semibold",
            showUnpriced ? "bg-primary-foreground/20 text-primary-foreground" : "bg-foreground/10 text-foreground"
          )}
        >
          {unpricedCount}
        </span>
      )}
    </button>
  );
}
