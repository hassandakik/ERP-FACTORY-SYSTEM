import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Container } from "lucide-react";
import { V5ProformaMobileLines } from "./V5ProformaMobileLines";

import type { Props } from "../createproformav5drawer/types";
import { useCreateProformaV5DrawerState } from "./useCreateProformaV5DrawerState";
import { CreateProformaV5DrawerSection } from "./CreateProformaV5DrawerSection";
import { CreateProformaV5DetailsForm } from "./CreateProformaV5DetailsForm";
import { SearchField } from "@/components/ui/search-field";
import { CreateProformaV5DrawerHeader } from "./CreateProformaV5DrawerHeader";
import { CreateProformaV5DrawerFooter } from "./CreateProformaV5DrawerFooter";
import { CATALOG_TRIGGER, V5_CONTAINER_NAME_INPUT, V5_REMOVE_CONTAINER_BUTTON } from "../shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export default function CreateProformaV5Drawer(props: Props) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    addContainer,
    appliedPrice,
    applyCatalogProductionPrice,
    applyCatalogSellingPrice,
    articleRows,
    articleSearch,
    catalogCategories,
    catalogFilter,
    containerCount,
    containerNames,
    createMutation,
    customerId,
    customerPriceListQuery,
    customersQuery,
    destination,
    draftStatus,
    errors,
    filledLines,
    garbageWipersCount,
    handleQtyChange,
    handleQtyKeyDown,
    handleSubmit,
    hideNonPositive,
    isActive,
    kgPrices,
    map,
    n,
    negativeCount,
    nonPositiveCount,
    onClose,
    pricingModes,
    productsQuery,
    proformaName,
    qtyRefs,
    quantities,
    removeContainer,
    sellingPrices,
    sendToLoading,
    setAppliedPrice,
    setArticleSearch,
    setCatalogFilter,
    setContainerCount,
    setCustomerId,
    setDestination,
    setErrors,
    setHideNonPositive,
    setIsActive,
    setKgPrices,
    setPricingModes,
    setProformaName,
    setSellingPrices,
    setSendToLoading,
    setShowGarbageWipers,
    setShowNegativeOnly,
    showGarbageWipers,
    showZeroItems,
    setShowZeroItems,
    zeroItemCount,
    showNegativeOnly,
    totalExpected,
    totalKg,
    totalQty,
    totalValue,
    updateContainerName,
    visibleRows,
    visibleTotalBalance,
    warningCount,
  } = useCreateProformaV5DrawerState(props);

  return (
    <div className="flex min-w-0 flex-col bg-background pb-5" data-testid="page-create-proforma-v5">
      <CreateProformaV5DrawerHeader
        visibleRows={visibleRows}
        totalQty={totalQty}
        totalExpected={totalExpected}
        totalKg={totalKg}
        warningCount={warningCount}
      />

      {/* Top fields */}
      <CreateProformaV5DetailsForm
        appliedPrice={appliedPrice}
        applyCatalogProductionPrice={applyCatalogProductionPrice}
        applyCatalogSellingPrice={applyCatalogSellingPrice}
        articleRows={articleRows}
        containerCount={containerCount}
        customerId={customerId}
        customerPriceListQuery={customerPriceListQuery}
        customersQuery={customersQuery}
        destination={destination}
        draftStatus={draftStatus}
        errors={errors}
        garbageWipersCount={garbageWipersCount}
        hideNonPositive={hideNonPositive}
        isActive={isActive}
        negativeCount={negativeCount}
        nonPositiveCount={nonPositiveCount}
        productsQuery={productsQuery}
        proformaName={proformaName}
        sendToLoading={sendToLoading}
        setAppliedPrice={setAppliedPrice}
        setContainerCount={setContainerCount}
        setCustomerId={setCustomerId}
        setDestination={setDestination}
        setErrors={setErrors}
        setHideNonPositive={setHideNonPositive}
        setIsActive={setIsActive}
        setProformaName={setProformaName}
        setSellingPrices={setSellingPrices}
        setSendToLoading={setSendToLoading}
        setShowGarbageWipers={setShowGarbageWipers}
        setShowNegativeOnly={setShowNegativeOnly}
        showGarbageWipers={showGarbageWipers}
        showZeroItems={showZeroItems}
        setShowZeroItems={setShowZeroItems}
        zeroItemCount={zeroItemCount}
        showNegativeOnly={showNegativeOnly}
      />

      {/* Container names panel */}
      {sendToLoading && (
        <div className="px-5 py-3 border-b shrink-0 bg-muted/20">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground">{t("factory-sales.containerNamesClickTo")}</p>
            <Button size="sm" variant="outline" onClick={addContainer} data-testid="button-v5-add-container">
              <Plus className="h-3.5 w-3.5 me-1" />
              {t("factory-sales.add")}
            </Button>
          </div>
          {errors.containers && <p className="text-xs text-destructive mb-1">{errors.containers}</p>}
          <div className="flex flex-wrap gap-2 max-h-32 overflow-auto">
            {containerNames.map((name, idx) => (
              <div key={idx} className="flex items-center gap-1 bg-background border rounded-md px-2 py-2.5">
                <Container className="h-3 w-3 text-muted-foreground shrink-0" />
                <Input
                  value={name}
                  onChange={(e) => updateContainerName(idx, e.target.value)}
                  {...V5_CONTAINER_NAME_INPUT}
                  data-testid={`input-v5-container-name-${idx}`}
                />
                {containerNames.length > 1 && (
                  <button
                    onClick={() => removeContainer(idx)}
                    {...V5_REMOVE_CONTAINER_BUTTON}
                    data-testid={`button-v5-remove-container-${idx}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {errors.lines && (
        <div className="px-5 py-2 bg-destructive/10 border-b shrink-0">
          <p className="text-xs text-destructive">{errors.lines}</p>
        </div>
      )}

      {/* Search bar */}
      <div className="mx-3 flex flex-wrap items-end gap-3 border-x border-b bg-card/70 px-3.5 py-3 sm:mx-5 sm:px-4">
        <SearchField
          value={articleSearch}
          onValueChange={setArticleSearch}
          placeholder={t("factory-sales.searchProductNameOr")}
          wrapperClassName="w-full sm:w-72"
          className="h-10 rounded-lg text-sm"
          data-testid="input-v5-create-search"
          clearTestId="button-v5-create-clear-search"
        />
        <div className="w-full sm:w-56">
          <Label className="mb-1 block text-xs font-medium">{t("factory-sales.catalog")}</Label>
          <Select value={catalogFilter} onValueChange={setCatalogFilter}>
            <SelectTrigger {...CATALOG_TRIGGER} data-testid="select-v5-create-catalog">
              <SelectValue placeholder={t("factory-sales.allCatalogs")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("factory-sales.allCatalogs")}</SelectItem>
              {catalogCategories.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
              {articleRows.some((row) => !row.categoryName?.trim()) && (
                <SelectItem value="__uncategorized__">{t("factory-sales.uncategorized")}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Both views write to the same proforma draft; only one is visible. */}
      <V5ProformaMobileLines
        variant="create"
        rows={visibleRows}
        quantities={quantities}
        prices={sellingPrices}
        kgPrices={kgPrices}
        pricingModes={pricingModes}
        onQuantityChange={handleQtyChange}
        onPriceChange={(code, value) => setSellingPrices((previous) => ({ ...previous, [code]: value }))}
        onKgPriceChange={(code, value) => setKgPrices((previous) => ({ ...previous, [code]: value }))}
        onModeChange={(code, value) => setPricingModes((previous) => ({ ...previous, [code]: value }))}
        weightPerBale={(code) => Number(map.get(code)?.weightPerBaleKg || 0)}
        shortageCount={(row, qty) => Math.max(0, qty * (sendToLoading && n > 0 ? n : 1) - (row.currentStock ?? 0))}
        multiplier={sendToLoading && n > 0 ? n : 1}
        errors={errors}
      />
      {/* Desktop table remains unchanged for spreadsheet-style editing. */}
      <CreateProformaV5DrawerSection
        errors={errors}
        handleQtyChange={handleQtyChange}
        handleQtyKeyDown={handleQtyKeyDown}
        kgPrices={kgPrices}
        map={map}
        n={n}
        pricingModes={pricingModes}
        qtyRefs={qtyRefs}
        quantities={quantities}
        sellingPrices={sellingPrices}
        sendToLoading={sendToLoading}
        setKgPrices={setKgPrices}
        setPricingModes={setPricingModes}
        setSellingPrices={setSellingPrices}
        totalExpected={totalExpected}
        totalKg={totalKg}
        totalQty={totalQty}
        totalValue={totalValue}
        visibleRows={visibleRows}
        visibleTotalBalance={visibleTotalBalance}
      />

      {/* Footer */}
      <CreateProformaV5DrawerFooter
        filledLines={filledLines}
        totalQty={totalQty}
        totalKg={totalKg}
        sendToLoading={sendToLoading}
        n={n}
        totalExpected={totalExpected}
        warningCount={warningCount}
        onClose={onClose}
        handleSubmit={handleSubmit}
        createMutation={createMutation}
      />
    </div>
  );
}
