import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { Redirect } from "wouter";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatLabelNum } from "@/lib/labelHtml";
import { useWipersReEntryState } from "./useWipersReEntryState";
import { WipersReEntryCreatePanel } from "./WipersReEntryCreatePanel";

export default function WipersReEntry() {
  const {
    activeLocations,
    addToCart,
    assignWorker,
    balesLoading,
    cart,
    cleanupMutation,
    cleanupOpen,
    cleanupSelectedIds,
    cleanupTotalKg,
    colors,
    confirmOpen,
    createdBales,
    currentWipersBales,
    designPickerOpen,
    entryDate,
    exportCsv,
    filteredProducts,
    handleKeyDown,
    handlePrint,
    handlePrintAll,
    navigate,
    openBrowserPrint,
    pendingLabels,
    productsLoading,
    removeItem,
    scanRef,
    searchError,
    searchInput,
    selectedLocationId,
    setCart,
    setCleanupOpen,
    setConfirmOpen,
    setDesignPickerOpen,
    setEntryDate,
    setPendingLabels,
    setQtyDirect,
    setSearchError,
    setSearchInput,
    setSelectedLocationId,
    setShowDropdown,
    setSupervisorPassword,
    setSupervisorUsername,
    showDropdown,
    showRelabeling,
    showWipersReEntry,
    stockEntryMutation,
    supervisorPassword,
    supervisorUsername,
    toast,
    toggleCleanupSelect,
    toggleSelectAll,
    totalKg,
    totalQty,
    updateQty,
    updateWeight,
    wiperProducts,
    workers,
  } = useWipersReEntryState();

  if (!showWipersReEntry && showRelabeling) {
    return <Redirect replace to="/factory/bale-relabeling" />;
  }
  if (!showWipersReEntry) {
    return (
      <div className="p-6 text-sm text-muted-foreground">No Bale Relabeling tabs are available for this user.</div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      {/* Sub-nav tabs */}
      <TabsList aria-label="Bale relabeling sections" className="px-3 pt-4 sm:px-6">
        {showRelabeling && (
          <PillTabButton
            selected={false}
            onClick={() => navigate("/factory/bale-relabeling")}
            data-testid="tab-relabeling"
          >
            Bale Relabeling
          </PillTabButton>
        )}
        <PillTabButton selected data-testid="tab-wipers-re-entry">
          Wipers Re-Entry by Date
        </PillTabButton>
      </TabsList>

      <WipersReEntryCreatePanel
        activeLocations={activeLocations}
        entryDate={entryDate}
        selectedLocationId={selectedLocationId}
        setCart={setCart}
        setEntryDate={setEntryDate}
        setSelectedLocationId={setSelectedLocationId}
        workers={workers}
        addToCart={addToCart}
        assignWorker={assignWorker}
        cart={cart}
        filteredProducts={filteredProducts}
        handleKeyDown={handleKeyDown}
        productsLoading={productsLoading}
        removeItem={removeItem}
        scanRef={scanRef}
        searchError={searchError}
        searchInput={searchInput}
        setConfirmOpen={setConfirmOpen}
        setQtyDirect={setQtyDirect}
        setSearchError={setSearchError}
        setSearchInput={setSearchInput}
        setShowDropdown={setShowDropdown}
        showDropdown={showDropdown}
        toast={toast}
        totalKg={totalKg}
        totalQty={totalQty}
        updateQty={updateQty}
        updateWeight={updateWeight}
        wiperProducts={wiperProducts}
        balesLoading={balesLoading}
        cleanupMutation={cleanupMutation}
        cleanupOpen={cleanupOpen}
        cleanupSelectedIds={cleanupSelectedIds}
        cleanupTotalKg={cleanupTotalKg}
        currentWipersBales={currentWipersBales}
        setCleanupOpen={setCleanupOpen}
        setSupervisorPassword={setSupervisorPassword}
        setSupervisorUsername={setSupervisorUsername}
        supervisorPassword={supervisorPassword}
        supervisorUsername={supervisorUsername}
        toggleCleanupSelect={toggleCleanupSelect}
        toggleSelectAll={toggleSelectAll}
        createdBales={createdBales}
        handlePrint={handlePrint}
        handlePrintAll={handlePrintAll}
        exportCsv={exportCsv}
      />

      {/* Confirm dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Confirm Wipers Re-Entry</DialogTitle>
            <DialogDescription>Review details before creating bales</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
              <span className="text-muted-foreground">Entry Date</span>
              <span className="font-semibold text-primary" data-testid="text-confirm-date">
                {entryDate}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
              <span className="text-muted-foreground">Location</span>
              <span className="font-semibold" data-testid="text-confirm-location">
                {activeLocations.find((l) => l.id.toString() === selectedLocationId)?.name || "-"}
              </span>
            </div>
            <div className="table-responsive">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 z-30 bg-background">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-end">Qty</TableHead>
                    <TableHead className="text-end">Weight/Bale</TableHead>
                    <TableHead className="text-end">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cart.map((item) => (
                    <TableRow key={item.productId}>
                      <TableCell className="text-xs">{item.product.name}</TableCell>
                      <TableCell className="text-end font-mono text-xs">{item.qty}</TableCell>
                      <TableCell className="text-end font-mono text-xs">{item.weightPerBaleKg} kg</TableCell>
                      <TableCell className="text-end font-mono text-xs">
                        {formatLabelNum(item.qty * item.weightPerBaleKg)} kg
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-between rounded-md border px-3 py-2 font-semibold">
              <span>Total: {totalQty} bales</span>
              <span>{formatLabelNum(totalKg)} kg</span>
            </div>
            <div className="rounded-md bg-warning-soft border border-warning-soft-border px-3 py-2 text-xs text-warning-soft-foreground space-y-1">
              <p className="flex items-center gap-1 font-medium">
                <AlertTriangle className="h-3 w-3" /> Important
              </p>
              <p>
                Bales will be recorded under <strong>{entryDate}</strong>, not today's date.
              </p>
              <p>New reference numbers continue from the existing REF sequence.</p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmOpen(false)} data-testid="button-confirm-cancel">
              Cancel
            </Button>
            <Button
              onClick={() => stockEntryMutation.mutate()}
              disabled={stockEntryMutation.isPending}
              data-testid="button-confirm-submit"
            >
              {stockEntryMutation.isPending ? "Creating..." : `Create ${totalQty} Bales`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* A4 Design color picker */}
      <Dialog open={designPickerOpen} onOpenChange={setDesignPickerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Choose Label Design</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            {colors.map((opt) => (
              <Button
                key={opt.value}
                variant="outline"
                onClick={() => {
                  setDesignPickerOpen(false);
                  if (pendingLabels) openBrowserPrint(pendingLabels, "A4", opt.value);
                  setPendingLabels(null);
                }}
                data-testid={`button-design-${opt.value}`}
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full me-2 shrink-0 border border-border/50"
                  style={{ background: opt.color }}
                />
                {opt.label}
              </Button>
            ))}
          </div>
          <DialogFooter><Button variant="secondary" onClick={() => { setDesignPickerOpen(false); if (pendingLabels) openBrowserPrint(pendingLabels, "A4", NO_LABEL_BRANDING); setPendingLabels(null); }} data-testid="button-design-none">No Branding</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
