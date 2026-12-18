import { OrderActions, FreightCreditor } from "./linkedOrderControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { ArrowLeft, Loader2, Search, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { PurchaseOrderEditSection } from "./PurchaseOrderEditSection";
import { PurchaseOrderEditCharges } from "./PurchaseOrderEditCharges";
import { PurchaseOrderEditContent } from "./PurchaseOrderEditContent";
import { OrderItemSearchResults } from "./OrderItemSearchResults";

export default function PurchaseOrderEdit() {
  const model = usePurchaseOrderEditState();

  if (model.isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (model.error || !model.po) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Failed to load purchase order. {model.error?.message}</p>
            <Button variant="outline" onClick={() => model.navigate("/daybook")} className="mt-4">
              <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
              Back to Daybook
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const linked = model.po.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  const resolveModelPoCurrencyZmw = (activeModelPo: NonNullable<typeof model.po>) => activeModelPo.currency === "ZMW" && (
              <p className="text-sm text-muted-foreground rounded-md border p-3">
                Original purchase prices and charges are in Kwacha (K). Historical USD inventory and parent-company
                costs are fixed using{" "}
                {activeModelPo.historicalExchangeRate ? `K${activeModelPo.historicalExchangeRate} per USD` : "an unresolved rate"}
                {activeModelPo.historicalRateDate ? ` as of ${activeModelPo.historicalRateDate}` : ""}. To change currency or the
                rate, reverse and rebook.
              </p>
            );
  const renderOrderActions = () => <CardFooter className="flex flex-col-reverse sm:flex-row justify-between gap-2 flex-wrap">
    {!linked && (
      <Button
        variant="outline"
        onClick={() => model.syncParentJvMutation.mutate()}
        disabled={model.syncParentJvMutation.isPending}
        data-testid="button-sync-parent-jv"
      >
        {model.syncParentJvMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin me-2" />
        ) : (
          <RefreshCw className="h-4 w-4 me-2" />
        )}
        Sync PO &amp; Parent JV
      </Button>
    )}
    <OrderActions model={model} />
  </CardFooter>;
  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title="Edit Purchase Order"
        onBack={model.handleBack}
        meta={
          <span className="wrap-break-word">
            {model.po.supplierName} ({model.po.supplierCode}) | Container: {model.po.containerNumber}
          </span>
        }
      />
      <div className="flex flex-col sm:flex-row gap-4 relative" ref={model.containerRef}>
        <Card className={`flex-1 transition-all ${model.showItemSidebar ? "sm:me-[340px]" : ""}`}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>PO Details</span>
              <Badge variant={model.po.status === "Closed" ? "secondary" : "default"}>{model.po.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {resolveModelPoCurrencyZmw(model.po)}
            {linked && (
              <p className="text-sm text-muted-foreground">
                Saving quantities, rates and supported charges updates both companies together. Replacing a product
                requires an exact verified match in both companies. Original invoice history and line references remain
                protected.{!linked.editable ? " This PO is closed, received or not the complete linked order." : ""}
              </p>
            )}
            <fieldset disabled={!!linked}>
              <PurchaseOrderEditContent
                currency={model.currency}
                isFetchingNextPo={model.isFetchingNextPo}
                isNew={model.isNew}
                po={model.po}
                poNumber={model.poNumber}
                refetchNextPo={model.refetchNextPo}
                setCurrency={model.setCurrency}
                setPoNumber={model.setPoNumber}
                setStatus={model.setStatus}
                status={model.status}
              />
            </fieldset>

            <fieldset disabled={!!linked && !linked.editable}>
              <PurchaseOrderEditSection
                preserveLinkedIdentity={!!linked}
                allowLinkedProductReplacement={linked?.editable === true}
                activeRow={model.activeRow}
                containerRef={model.containerRef}
                filteredStockItems={model.filteredStockItems}
                itemDisplayName={model.itemDisplayName}
                focusIdRef={model.focusIdRef}
                handleAddItem={model.handleAddItem}
                handleItemChange={model.handleItemChange}
                handleRemoveItem={model.handleRemoveItem}
                handleSelectItem={model.handleSelectItem}
                highlightedIndex={model.highlightedIndex}
                items={model.items}
                itemsTotal={model.itemsTotal}
                lineTotals={model.lineTotals}
                priceSymbol={model.priceSymbol}
                searchTerm={model.searchTerm}
                setActiveRow={model.setActiveRow}
                setHighlightedIndex={model.setHighlightedIndex}
                setSearchTerm={model.setSearchTerm}
                setShowItemSidebar={model.setShowItemSidebar}
                setSidebarTop={model.setSidebarTop}
                showItemSidebar={model.showItemSidebar}
                totalQuantity={model.totalQuantity}
              />
            </fieldset>

            <fieldset disabled={!!linked && (!linked.editable || !historical)}>
              <PurchaseOrderEditCharges
                linkedMode={!!linked}
                linkedFreightContext={linked?.freightContext}
                chargesTotal={model.chargesTotal}
                discount={model.discount}
                documentCharges={model.documentCharges}
                freight={model.freight}
                freightOwnAccountId={model.freightOwnAccountId}
                freightPaidBy={model.freightPaidBy}
                freightParentAccountId={model.freightParentAccountId}
                fumigation={model.fumigation}
                grandTotal={model.grandTotal}
                isFactory={model.isFactory}
                itemsTotal={model.itemsTotal}
                ledgerAccounts={model.ledgerAccounts}
                otherCharges={model.otherCharges}
                parentFreightAccounts={model.parentFreightAccounts}
                priceSymbol={model.priceSymbol}
                setDiscount={model.setDiscount}
                setDocumentCharges={model.setDocumentCharges}
                setFreight={model.setFreight}
                setFreightOwnAccountId={model.setFreightOwnAccountId}
                setFreightPaidBy={model.setFreightPaidBy}
                setFreightParentAccountId={model.setFreightParentAccountId}
                setFumigation={model.setFumigation}
                setOtherCharges={model.setOtherCharges}
                setSurcharge={model.setSurcharge}
                surcharge={model.surcharge}
              />
            </fieldset>
            <FreightCreditor model={model} />
            {linked && (
              <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
                {historical && (
                  <label>
                    Adjustment document reference
                    <Input
                      value={model.adjustmentReference}
                      onChange={(e) => model.setAdjustmentReference(e.target.value)}
                      maxLength={180}
                    />
                  </label>
                )}
                <label className="sm:col-span-2">
                  Reason / reviewed document evidence
                  <Input
                    value={model.adjustmentReason}
                    onChange={(e) => model.setAdjustmentReason(e.target.value)}
                    maxLength={1000}
                  />
                </label>
                {historical && (
                  <label className="flex items-start gap-2 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={model.adjustmentConfirmed}
                      onChange={(e) => model.setAdjustmentConfirmed(e.target.checked)}
                    />
                    I reviewed the actual adjustment document and approve the mirrored accounting correction.
                  </label>
                )}
              </div>
            )}
          </CardContent>
          {renderOrderActions()}
        </Card>
        {model.showItemSidebar && (
          <Card
            className="w-full sm:w-80 shrink-0 sm:absolute sm:end-0 z-10"
            style={{ top: `${model.sidebarTop}px` }}
            ref={model.sidebarRef}
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Search className="h-4 w-4" />
                Search Items
              </CardTitle>
            </CardHeader>
            <OrderItemSearchResults
              {...{
                filteredStockItems: model.filteredStockItems,
                highlightedIndex: model.highlightedIndex,
                handleSelectItem: model.handleSelectItem,
              }}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
