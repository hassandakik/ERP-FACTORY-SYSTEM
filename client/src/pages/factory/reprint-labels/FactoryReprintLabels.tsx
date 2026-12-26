import { ReprintLabelDesignDialog } from "./ReprintLabelDesignDialog";
import { PageHeader } from "@/components/PageHeader";
import { Tag, MapPin } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LabelPrintSettings } from "@/components/LabelPrintSettings";
import { useFactoryReprintLabelsState } from "./useFactoryReprintLabelsState";
import { FactoryReprintLabelsSection } from "./FactoryReprintLabelsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export default function FactoryReprintLabels() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    refetchBales,
    balesError,
    allFilteredSelected,
    articleCodeFilters,
    articleCodeSearch,
    articlePickerOpen,
    balesData,
    balesLoading,
    colors,
    deselectAll,
    designPickerOpen,
    filteredBales,
    handlePrint,
    locations,
    locationsLoading,
    openBrowserPrint,
    pendingLabels,
    recordChanges,
    search,
    selectAll,
    selectedIds,
    selectedLocation,
    selectedLocationId,
    setArticleCodeFilters,
    setArticleCodeSearch,
    setArticlePickerOpen,
    setDesignPickerOpen,
    setSearch,
    setSelectedIds,
    setSelectedLocationId,
    toggleSelect,
    uniqueArticleCodes,
  } = useFactoryReprintLabelsState();

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <PageHeader title={t("factory-stock.reprintLabels")} icon={<Tag className="h-5 w-5" />} />
          <p className="text-sm text-muted-foreground mt-0.5">{t("factory-stock.selectALocationFilter")}</p>
        </div>
        <LabelPrintSettings />
      </div>

      {/* Location picker */}
      <Card className="p-4">
        <div className="flex items-center gap-3 flex-wrap">
          <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="text-sm font-medium">{t("factory-stock.location2")}</span>
          <Select
            value={selectedLocationId}
            onValueChange={(val) => {
              setSelectedLocationId(val);
              setSelectedIds(new Set());
              setSearch("");
              setArticleCodeFilters(new Set());
              setArticleCodeSearch("");
            }}
            data-testid="select-location"
          >
            <SelectTrigger
              aria-label={t("factory-stock.location")}
              className="w-full sm:w-[240px]"
              data-testid="select-location-trigger"
            >
              <SelectValue placeholder={t("factory-stock.chooseALocation")} />
            </SelectTrigger>
            <SelectContent>
              {locationsLoading ? (
                <SelectItem value="__loading__" disabled>
                  {t("factory-stock.loading2")}
                </SelectItem>
              ) : (
                locations.map((loc) => (
                  <SelectItem key={loc.id} value={String(loc.id)} data-testid={`option-location-${loc.id}`}>
                    {loc.name}
                    {loc.city ? ` — ${loc.city}` : ""}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
          {selectedLocation && (
            <Badge variant="secondary" className="text-xs">
              {balesLoading
                ? t("factory-stock.loading2")
                : t("factory-stock.baleSInStock2", { count: String(balesData.length) })}
            </Badge>
          )}
        </div>
      </Card>

      {/* Only show content once a location is picked */}
      {selectedLocationId && (
        <FactoryReprintLabelsSection
          refetchBales={refetchBales}
          balesError={balesError}
          allFilteredSelected={allFilteredSelected}
          articleCodeFilters={articleCodeFilters}
          articleCodeSearch={articleCodeSearch}
          articlePickerOpen={articlePickerOpen}
          balesData={balesData}
          balesLoading={balesLoading}
          deselectAll={deselectAll}
          filteredBales={filteredBales}
          handlePrint={handlePrint}
          recordChanges={recordChanges}
          search={search}
          selectAll={selectAll}
          selectedIds={selectedIds}
          setArticleCodeFilters={setArticleCodeFilters}
          setArticleCodeSearch={setArticleCodeSearch}
          setArticlePickerOpen={setArticlePickerOpen}
          setSearch={setSearch}
          toggleSelect={toggleSelect}
          uniqueArticleCodes={uniqueArticleCodes}
        />
      )}

      {/* A4 design picker dialog */}
      <ReprintLabelDesignDialog
        designPickerOpen={designPickerOpen}
        setDesignPickerOpen={setDesignPickerOpen}
        colors={colors}
        openBrowserPrint={openBrowserPrint}
        pendingLabels={pendingLabels}
      />
    </div>
  );
}
