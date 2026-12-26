import { ArrowRight, Info, Loader2, RefreshCw, Replace } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StockItemCombobox } from "@/components/vouchers/StockItemCombobox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PeriodFilter } from "@/components/ui/period-filter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { displayMoney, displayQty } from "./POSItemReplacementTypes";
import { usePOSItemReplacementState } from "./usePOSItemReplacementState";
import { POSItemReplacementCardSection } from "./POSItemReplacementCardSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemReplacementCatalog } from "@/i18n/catalog/item-replacement";

export default function POSItemReplacement() {
  const { t, tNode } = useModuleTranslation(itemReplacementCatalog);
  const {
    activeStockItems,
    affectedVoucherCount,
    canSubmit,
    candidateData,
    candidatesFetching,
    candidatesLoading,
    fromDate,
    locationId,
    recordChanges,
    refetchCandidates,
    replaceQuantities,
    replacementItem,
    replacementLastSoldPrice,
    replacementLastSoldPriceLoading,
    replacementMutation,
    replacementStockItems,
    rows,
    selectedReplacements,
    setFromDate,
    setLocationId,
    setReplaceQuantities,
    setReplacementItem,
    setSourceItem,
    setToDate,
    sourceItem,
    toDate,
    totalReplaceQty,
    updateQty,
    visibleLocations,
  } = usePOSItemReplacementState();

  const renderCardContent = () => (
    <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div>
        <p className="font-medium text-sm">
          {tNode("item-replacement.replaceQtyFrom", {
            displayQty: displayQty(totalReplaceQty),
            name: sourceItem?.name,
            name2: replacementItem?.name || t("item-replacement.chooseCorrectItem"),
          })}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {t("item-replacement.affectedSales", {
            count: affectedVoucherCount,
            lines: t("item-replacement.selectedSaleLines", { count: selectedReplacements.length }),
          })}
        </p>
      </div>
      {recordChanges.allowed && (
        <Button
          type="button"
          onClick={() => replacementMutation.mutate()}
          disabled={!canSubmit}
          data-testid="button-apply-pos-item-replacements"
          className="min-w-[210px]"
        >
          {replacementMutation.isPending ? (
            <Loader2 className="h-4 w-4 me-2 animate-spin" />
          ) : (
            <Replace className="h-4 w-4 me-2" />
          )}
          {tNode("item-replacement.applyReplacements", { count: selectedReplacements.length })}
        </Button>
      )}
    </CardContent>
  );
  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 max-w-[1500px] mx-auto">
      <PageHeader
        title={t("item-replacement.posItemReplacement")}
        subtitle={t("item-replacement.correctItemsEnteredOn")}
      />

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>{t("item-replacement.correctionOnly")}</AlertTitle>
        <AlertDescription>{t("item-replacement.theOriginalSellingPrice")}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Replace className="h-4 w-4" />
            {t("item-replacement.chooseWhatToReplace")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-end">
            <div className="space-y-2">
              <Label>{t("item-replacement.location")}</Label>
              <Select
                value={locationId ? String(locationId) : ""}
                onValueChange={(value) => {
                  setLocationId(Number(value));
                  setReplaceQuantities({});
                }}
              >
                <SelectTrigger
                  data-testid="select-pos-replacement-location"
                  aria-label={t("item-replacement.location")}
                >
                  <SelectValue placeholder={t("item-replacement.chooseLocation")} />
                </SelectTrigger>
                <SelectContent>
                  {visibleLocations.map((location) => (
                    <SelectItem key={location.id} value={String(location.id)}>
                      {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t("item-replacement.wrongItemInPos")}</Label>
              <StockItemCombobox
                value={sourceItem}
                onChange={(id, name) => {
                  setSourceItem({ id, name });
                  if (replacementItem?.id === id) setReplacementItem(null);
                  setReplaceQuantities({});
                }}
                stockItems={activeStockItems}
                testIdPrefix="button-pos-replacement-source"
                ariaLabel={t("item-replacement.wrongItemInPos")}
              />
            </div>

            <div className="hidden xl:flex justify-center pb-2">
              <ArrowRight className="h-5 w-5 text-muted-foreground rtl:-scale-x-100" />
            </div>

            <div className="space-y-2">
              <Label>{t("item-replacement.correctItem")}</Label>
              <StockItemCombobox
                value={replacementItem}
                onChange={(id, name) => setReplacementItem({ id, name })}
                stockItems={replacementStockItems}
                testIdPrefix="button-pos-replacement-target"
                ariaLabel={t("item-replacement.correctItem")}
              />
              {replacementItem && (
                <ReplacementLastPriceNote
                  replacementLastSoldPrice={replacementLastSoldPrice}
                  replacementLastSoldPriceLoading={replacementLastSoldPriceLoading}
                />
              )}
            </div>

            <div className="space-y-2">
              <Label>{t("item-replacement.period")}</Label>
              <PeriodFilter
                value={{ fromDate, toDate, preset: fromDate || toDate ? "custom" : "all_time" }}
                onChange={(v) => {
                  setFromDate(v.fromDate);
                  setToDate(v.toDate);
                  setReplaceQuantities({});
                }}
                data-testid="pos-replacement-period"
              />
            </div>
          </div>

          {locationId && sourceItem && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetchCandidates()}
                disabled={candidatesFetching}
              >
                <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${candidatesFetching ? "animate-spin" : ""}`} />
                {t("item-replacement.refreshSales")}
              </Button>
              <Badge variant="secondary">
                {tNode("item-replacement.matchingPosLines", {
                  count: Number(candidateData?.count),
                  count2: candidateData?.count ?? 0,
                })}
              </Badge>
              {candidateData?.capped && (
                <Badge variant="destructive">{t("item-replacement.showingNewest500Rows")}</Badge>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <POSItemReplacementCardSection
        candidatesLoading={candidatesLoading}
        locationId={locationId}
        replaceQuantities={replaceQuantities}
        replacementItem={replacementItem}
        replacementLastSoldPrice={replacementLastSoldPrice}
        replacementLastSoldPriceLoading={replacementLastSoldPriceLoading}
        rows={rows}
        selectedReplacements={selectedReplacements}
        setReplaceQuantities={setReplaceQuantities}
        sourceItem={sourceItem}
        updateQty={updateQty}
      />
      {selectedReplacements.length > 0 && (
        <Card className="sticky bottom-3 shadow-lg border-primary/30">{renderCardContent()}</Card>
      )}
    </div>
  );
}

function ReplacementLastPriceNote({
  replacementLastSoldPrice,
  replacementLastSoldPriceLoading,
}: {
  replacementLastSoldPrice: string | null;
  replacementLastSoldPriceLoading: boolean;
}) {
  const { t } = useModuleTranslation(itemReplacementCatalog);
  return (
    <div className="min-h-5 text-xs text-muted-foreground flex items-center gap-1.5">
      {replacementLastSoldPriceLoading ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <>
          <span>{t("item-replacement.lastSoldAtThis")}</span>
          <span className="font-mono font-medium text-foreground">
            {replacementLastSoldPrice === null
              ? t("item-replacement.noPriorSale")
              : displayMoney(replacementLastSoldPrice)}
          </span>
        </>
      )}
    </div>
  );
}
