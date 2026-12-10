import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card";
import { ArrowLeft, Loader2, Save, Search, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PageHeader } from "@/components/PageHeader";
import { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
import { PurchaseOrderEditSection } from "./PurchaseOrderEditSection";
import { PurchaseOrderEditCharges } from "./PurchaseOrderEditCharges";
import { EmptyState } from "@/components/ui/page-state";
import { PurchaseOrderEditContent } from "./PurchaseOrderEditContent";

export default function PurchaseOrderEdit() {
  const {
    freightCreditorSelection,setFreightCreditorSelection,freightCreditorConfirmed,setFreightCreditorConfirmed,
    adjustmentReason,setAdjustmentReason,adjustmentReference,setAdjustmentReference,adjustmentConfirmed,setAdjustmentConfirmed,
    activeRow,
    chargesTotal,
    containerRef,
    currency,
    discount,
    documentCharges,
    error,
    filteredStockItems,
    itemDisplayName,
    focusIdRef,
    freight,
    freightOwnAccountId,
    freightPaidBy,
    freightParentAccountId,
    fumigation,
    grandTotal,
    handleAddItem,
    handleBack,
    handleItemChange,
    handleRemoveItem,
    handleSave,
    handleSelectItem,
    highlightedIndex,
    isFactory,
    isFetchingNextPo,
    isLoading,
    isNew,
    items,
    itemsTotal,
    ledgerAccounts,
    lineTotals,
    navigate,
    otherCharges,
    parentFreightAccounts,
    po,
    poNumber,
    priceSymbol,
    refetchNextPo,
    searchTerm,
    setActiveRow,
    setCurrency,
    setDiscount,
    setDocumentCharges,
    setFreight,
    setFreightOwnAccountId,
    setFreightPaidBy,
    setFreightParentAccountId,
    setFumigation,
    setHighlightedIndex,
    setOtherCharges,
    setPoNumber,
    setSearchTerm,
    setShowItemSidebar,
    setSidebarTop,
    setStatus,
    setSurcharge,
    showItemSidebar,
    sidebarRef,
    sidebarTop,
    status,
    surcharge,
    syncParentJvMutation,
    totalQuantity,
    updateMutation,
  } = usePurchaseOrderEditState();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !po) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Failed to load purchase order. {error?.message}</p>
            <Button variant="outline" onClick={() => navigate("/daybook")} className="mt-4">
              <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
              Back to Daybook
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const linked=po.linkedEdit;
  const historical=linked?.originKind==="historical-po";
  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title="Edit Purchase Order"
        onBack={handleBack}
        meta={
          <span className="wrap-break-word">
            {po.supplierName} ({po.supplierCode}) | Container: {po.containerNumber}
          </span>
        }
      />

      <div className="flex flex-col sm:flex-row gap-4 relative" ref={containerRef}>
        <Card className={`flex-1 transition-all ${showItemSidebar ? "sm:me-[340px]" : ""}`}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>PO Details</span>
              <Badge variant={po.status === "Closed" ? "secondary" : "default"}>{po.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {po.currency === "ZMW" && (
              <p className="text-sm text-muted-foreground rounded-md border p-3">
                Original purchase prices and charges are in Kwacha (K). Historical USD inventory and parent-company
                costs are fixed using{" "}
                {po.historicalExchangeRate ? `K${po.historicalExchangeRate} per USD` : "an unresolved rate"}
                {po.historicalRateDate ? ` as of ${po.historicalRateDate}` : ""}. To change currency or the rate,
                reverse and rebook.
              </p>
            )}
            {linked&&<p className="text-sm text-muted-foreground">Saving quantities, rates and supported charges updates both companies together. Replacing a product requires an exact verified match in both companies. Original invoice history and line references remain protected.{!linked.editable?" This PO is closed, received or not the complete linked order.":""}</p>}
            <fieldset disabled={!!linked}>
            <PurchaseOrderEditContent
              currency={currency}
              isFetchingNextPo={isFetchingNextPo}
              isNew={isNew}
              po={po}
              poNumber={poNumber}
              refetchNextPo={refetchNextPo}
              setCurrency={setCurrency}
              setPoNumber={setPoNumber}
              setStatus={setStatus}
              status={status}
            />
            </fieldset>

            <fieldset disabled={!!linked&&!linked.editable}>
            <PurchaseOrderEditSection
              preserveLinkedIdentity={!!linked}
              allowLinkedProductReplacement={linked?.editable === true}
              activeRow={activeRow}
              containerRef={containerRef}
              filteredStockItems={filteredStockItems}
              itemDisplayName={itemDisplayName}
              focusIdRef={focusIdRef}
              handleAddItem={handleAddItem}
              handleItemChange={handleItemChange}
              handleRemoveItem={handleRemoveItem}
              handleSelectItem={handleSelectItem}
              highlightedIndex={highlightedIndex}
              items={items}
              itemsTotal={itemsTotal}
              lineTotals={lineTotals}
              priceSymbol={priceSymbol}
              searchTerm={searchTerm}
              setActiveRow={setActiveRow}
              setHighlightedIndex={setHighlightedIndex}
              setSearchTerm={setSearchTerm}
              setShowItemSidebar={setShowItemSidebar}
              setSidebarTop={setSidebarTop}
              showItemSidebar={showItemSidebar}
              totalQuantity={totalQuantity}
            />
            </fieldset>

            <fieldset disabled={!!linked&&(!linked.editable||!historical)}>
            <PurchaseOrderEditCharges
              linkedMode={!!linked}
              linkedFreightContext={linked?.freightContext}
              chargesTotal={chargesTotal}
              discount={discount}
              documentCharges={documentCharges}
              freight={freight}
              freightOwnAccountId={freightOwnAccountId}
              freightPaidBy={freightPaidBy}
              freightParentAccountId={freightParentAccountId}
              fumigation={fumigation}
              grandTotal={grandTotal}
              isFactory={isFactory}
              itemsTotal={itemsTotal}
              ledgerAccounts={ledgerAccounts}
              otherCharges={otherCharges}
              parentFreightAccounts={parentFreightAccounts}
              priceSymbol={priceSymbol}
              setDiscount={setDiscount}
              setDocumentCharges={setDocumentCharges}
              setFreight={setFreight}
              setFreightOwnAccountId={setFreightOwnAccountId}
              setFreightPaidBy={setFreightPaidBy}
              setFreightParentAccountId={setFreightParentAccountId}
              setFumigation={setFumigation}
              setOtherCharges={setOtherCharges}
              setSurcharge={setSurcharge}
              surcharge={surcharge}
            />
            </fieldset>
            {historical&&linked?.editable&&linked.freightContext?.freightEditable&&<div className="space-y-2 rounded border p-3 text-sm">
              <label className="block font-medium" htmlFor="linked-freight-creditor">Effective freight creditor</label>
              <select id="linked-freight-creditor" className="w-full rounded border bg-background p-2"
                value={freightCreditorSelection} onChange={e=>{setFreightCreditorSelection(e.target.value);setFreightCreditorConfirmed(false);}}>
                <option value="">Keep current — {linked.freightContext.payer==="supplier"?"Supplier":linked.freightContext.accountName}</option>
                <option value="supplier">External supplier</option>
                {(linked.freightContext.creditorChoices??[]).map(a=><option key={a.id} value={String(a.id)}>{a.code} — {a.name}</option>)}
              </select>
              <p className="text-muted-foreground">A change reallocates only the reviewed unpaid freight liability in Properties. It does not reverse cash or change the destination supplier.</p>
              {freightCreditorSelection!==""&&<label className="flex gap-2 items-start">
                <input type="checkbox" checked={freightCreditorConfirmed} onChange={e=>setFreightCreditorConfirmed(e.target.checked)}/>
                I confirm the original freight amount is still fully unpaid and the document supports this creditor correction.
              </label>}
            </div>}
            {linked&&<div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
              {historical&&<label>Adjustment document reference<Input value={adjustmentReference} onChange={e=>setAdjustmentReference(e.target.value)} maxLength={180}/></label>}
              <label className="sm:col-span-2">Reason / reviewed document evidence<Input value={adjustmentReason} onChange={e=>setAdjustmentReason(e.target.value)} maxLength={1000}/></label>
              {historical&&<label className="flex items-start gap-2 sm:col-span-2"><input type="checkbox" checked={adjustmentConfirmed} onChange={e=>setAdjustmentConfirmed(e.target.checked)}/>I reviewed the actual adjustment document and approve the mirrored accounting correction.</label>}
            </div>}
          </CardContent>
          <CardFooter className="flex flex-col-reverse sm:flex-row justify-between gap-2 flex-wrap">
            {!linked&&<Button
              variant="outline"
              onClick={() => syncParentJvMutation.mutate()}
              disabled={syncParentJvMutation.isPending}
              data-testid="button-sync-parent-jv"
            >
              {syncParentJvMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin me-2" />
              ) : (
                <RefreshCw className="h-4 w-4 me-2" />
              )}
              Sync PO &amp; Parent JV
            </Button>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate("/daybook")} data-testid="button-cancel">
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={updateMutation.isPending||!!linked&&(!linked.editable||adjustmentReason.trim().length<(historical?8:3)||historical&&(!adjustmentConfirmed||adjustmentReference.trim().length<5))} data-testid="button-save">
                {updateMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin me-2" />
                ) : (
                  <Save className="h-4 w-4 me-2" />
                )}
                Save
              </Button>
            </div>
          </CardFooter>
        </Card>

        {showItemSidebar && (
          <Card
            className="w-full sm:w-80 shrink-0 sm:absolute sm:end-0 z-10"
            style={{ top: `${sidebarTop}px` }}
            ref={sidebarRef}
          >
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Search className="h-4 w-4" />
                Search Items
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea className="h-[400px]">
                <div className="p-2 space-y-1">
                  {filteredStockItems.length === 0 ? (
                    <EmptyState title="No items found" className="py-8" />
                  ) : (
                    filteredStockItems.map((item, itemIndex) => {
                      const isHighlighted = itemIndex === highlightedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`w-full text-start px-3 py-2 rounded-md hover-elevate active-elevate-2 ${isHighlighted ? "bg-accent" : ""}`}
                          data-testid={`button-suggest-item-${item.id}`}
                          onMouseDown={(event) => {
                            event.preventDefault();
                            handleSelectItem(item);
                          }}
                        >
                          <div className="text-sm font-medium">{item.name}</div>
                        </button>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
