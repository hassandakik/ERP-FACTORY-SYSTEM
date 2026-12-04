import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Container } from "lucide-react";
import { V5ProformaMobileLines } from "./V5ProformaMobileLines";

import type { Props } from "./createproformav5drawer/types";
import { useCreateProformaV5DrawerState } from "./useCreateProformaV5DrawerState";
import { CreateProformaV5DrawerSection } from "./CreateProformaV5DrawerSection";
import { CreateProformaV5DetailsForm } from "./CreateProformaV5DetailsForm";
import { SearchField } from "@/components/ui/search-field";
import { CreateProformaV5DrawerHeader } from "./CreateProformaV5DrawerHeader";
import { CreateProformaV5DrawerFooter } from "./CreateProformaV5DrawerFooter";

export default function CreateProformaV5Drawer(props: Props) {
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
    setShowZeroItems,
    showGarbageWipers,
    showNegativeOnly,
    showZeroItems,
    totalExpected,
    totalKg,
    totalQty,
    totalValue,
    updateContainerName,
    visibleRows,
    visibleTotalBalance,
    warningCount,
    zeroItemCount,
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
        setShowZeroItems={setShowZeroItems}
        showGarbageWipers={showGarbageWipers}
        showNegativeOnly={showNegativeOnly}
        showZeroItems={showZeroItems}
        zeroItemCount={zeroItemCount}
      />

      {/* Container names panel */}
      {sendToLoading && (
        <div className="px-5 py-3 border-b shrink-0 bg-muted/20">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground">Container names — click to rename</p>
            <Button size="sm" variant="outline" onClick={addContainer} data-testid="button-v5-add-container">
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add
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
                  aria-label="Container"
                  className="h-6 text-xs border-0 p-0 w-28 bg-transparent focus-visible:ring-0"
                  data-testid={`input-v5-container-name-${idx}`}
                />
                {containerNames.length > 1 && (
                  <button
                    onClick={() => removeContainer(idx)}
                    aria-label="Remove"
                    className="text-muted-foreground/60 hover-elevate rounded-sm"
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
          placeholder="Search product name or code..."
          wrapperClassName="w-full sm:w-72"
          className="h-10 rounded-lg text-sm"
          data-testid="input-v5-create-search"
          clearTestId="button-v5-create-clear-search"
        />
        <div className="w-full sm:w-56">
          <Label className="mb-1 block text-xs font-medium">Catalog</Label>
          <Select value={catalogFilter} onValueChange={setCatalogFilter}>
            <SelectTrigger className="h-10 rounded-lg" aria-label="Catalog" data-testid="select-v5-create-catalog">
              <SelectValue placeholder="All Catalogs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Catalogs</SelectItem>
              {catalogCategories.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
              {articleRows.some((row) => !row.categoryName?.trim()) && (
                <SelectItem value="__uncategorized__">Uncategorized</SelectItem>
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
        shortageCount={(row, qty) =>
          Math.max(0, qty * (sendToLoading && n > 0 ? n : 1) - (row.stockAvailable - row.totalLoaded))
        }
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
