import type { ClientErrorLike } from "@/lib/clientError";
import { useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { FactoryMixBatch } from "@shared/schema";

import { SupplierCategoriesDialog } from "./production-raw-stock/ProductionRawStockHelpers";
import { MixBatchList } from "./production-raw-stock/MixBatchList";
import { KpiCards } from "./production-raw-stock/KpiCards";
import { OffloadDialog } from "./production-raw-stock/OffloadDialog";
import { FixedProductionPlannerDialog } from "./production-raw-stock/FixedProductionPlannerDialog";
import { StockAdjustmentDialog } from "./production-raw-stock/StockAdjustmentDialog";
import { DeductStockDialog } from "./production-raw-stock/DeductStockDialog";
import { AddToBatchDialog } from "./production-raw-stock/AddToBatchDialog";
import { CreateMixBatchDialog } from "@/components/CreateMixBatchDialog";
import { EditMixBatchDialog } from "@/components/EditMixBatchDialog";
import { ProductionRawStockHeader } from "./ProductionRawStockHeader";
import { ProductionRawStockTableSection } from "./ProductionRawStockTableSection";
import { useProductionRawStockData } from "./useProductionRawStockData";
import { API } from "@/lib/api/endpoints";

export default function ProductionRawStock() {
  const productionRawStockData = useProductionRawStockData();
  const {
    wrapAdminAction,
    AdminDialog,
    formatDisplayDate,
    toast,
    recordChanges,
    language,
    modeApiRequest,
    offloadDialogOpen,
    setOffloadDialogOpen,
    fixedPlannerOpen,
    setFixedPlannerOpen,
    categoriesDialogOpen,
    setCategoriesDialogOpen,
    adjustDialogOpen,
    setAdjustDialogOpen,
    deductDialogOpen,
    setDeductDialogOpen,
    addToBatchOpen,
    setAddToBatchOpen,
    createMixBatchOpen,
    setCreateMixBatchOpen,
    editBatch,
    setEditBatch,
    adjustingRow,
    setAdjustingRow,
    adjIsNewMaterial,
    setAdjIsNewMaterial,
    deductingRow,
    setDeductingRow,
    addToBatchSource,
    setAddToBatchSource,
    mixBatchDate,
    setMixBatchDate,
    mixBatchPrintRef,
    rawStock,
    rawStockLoading,
    rawStockError,
    mixBatches,
    mixBatchesLoading,
    factorySuppliers,
    suppliersLoading,
    suppliersError,
    ledgerAccounts,
    availableContainers,
    mixBatchesByDate,
    mixBatchesByDateLoading,
    reportCategories,
    reportAllocations,
    reportLoading,
    offloadMutation,
    createAdjustmentMutation,
    deductReceivedMutation,
    addToBatchMutation,
    deleteMixBatchMutation,
  } = productionRawStockData;

  const sendWhatsAppMutation = useMutation({
    mutationFn: async () => {
      if (!mixBatchPrintRef.current) throw new Error("Nothing to capture");
      if (!reportAllocations || reportLoading)
        throw new Error("Save a Fixed Production Plan before sending a target comparison.");
      const html2canvas = (await import("html2canvas")).default;
      const canvas = await html2canvas(mixBatchPrintRef.current, { backgroundColor: "#111827", scale: 2 });
      const imageBase64 = canvas.toDataURL("image/png");
      const res = await modeApiRequest("POST", "/api/factory/send-mix-batch-image-whatsapp", {
        imageBase64,
        date: mixBatchDate,
        fileName: `MixBatch_${mixBatchDate}.png`,
      });
      if (!res.ok) throw new Error((await res.json()).message || "Failed to send");
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Sent", description: "Mix batch details sent to WhatsApp group." });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    },
  });

  const kpiData = useMemo(() => {
    const rs = rawStock || [];
    const originalBatches = (mixBatches || []).filter((batch) => batch.carryForwardFromId == null);

    // Keep the Raw Production "Total Used" KPI on the exact same stored batch basis
    // as Production Overview -> Original Batches. Raw-stock rows can legitimately omit
    // historical suppliers that no longer have a current stock/adjustment row, while
    // mix-batch totals remain the authoritative historical usage/value record.
    const totalUsed = originalBatches.reduce((sum, batch) => sum + (parseFloat(batch.totalWeightKg || "0") || 0), 0);
    const totalUsedValue = originalBatches.reduce((sum, batch) => sum + (parseFloat(batch.totalCost || "0") || 0), 0);

    return {
      totalReceived: rs.reduce((sum, r) => sum + parseFloat(r.receivedKg || "0"), 0),
      totalReceivedValue: rs.reduce(
        (sum, r) => sum + parseFloat(r.receivedKg || "0") * parseFloat(r.costPerKgUsd || r.costPerKg || "0"),
        0
      ),
      totalUsed,
      totalUsedValue,
      totalFree: rs.reduce((sum, r) => sum + parseFloat(r.freeKg || "0"), 0),
      totalValue: rs.reduce((sum, r) => sum + parseFloat(r.valueRemainingUsd || r.valueRemaining || "0"), 0),
    };
  }, [rawStock, mixBatches]);

  return (
    <div className="min-w-0 space-y-4 p-3 sm:space-y-6 sm:p-6" data-testid="production-raw-stock-page">
      <ProductionRawStockHeader
        setFixedPlannerOpen={setFixedPlannerOpen}
        language={language}
        recordChanges={recordChanges}
        setCreateMixBatchOpen={setCreateMixBatchOpen}
        setOffloadDialogOpen={setOffloadDialogOpen}
        setCategoriesDialogOpen={setCategoriesDialogOpen}
      />

      <KpiCards {...kpiData} />

      <div className="grid min-w-0 gap-4 sm:gap-6">
        <ProductionRawStockTableSection
          rawStock={rawStock}
          setAdjIsNewMaterial={setAdjIsNewMaterial}
          setAdjustingRow={setAdjustingRow}
          setAdjustDialogOpen={setAdjustDialogOpen}
          setDeductingRow={setDeductingRow}
          setDeductDialogOpen={setDeductDialogOpen}
          setAddToBatchSource={setAddToBatchSource}
          setAddToBatchOpen={setAddToBatchOpen}
        />

        <section className="min-w-0 space-y-4">
          <MixBatchList
            mixBatches={mixBatches || []}
            isLoading={mixBatchesLoading}
            onEdit={(batch) => setEditBatch(batch as unknown as FactoryMixBatch)}
            onDelete={(id) => deleteMixBatchMutation.mutate(id)}
            onViewDetail={(batch) => setEditBatch(batch as unknown as FactoryMixBatch)}
            onSendWhatsApp={() => sendWhatsAppMutation.mutate()}
            isSendingWhatsApp={sendWhatsAppMutation.isPending}
            mixBatchDate={mixBatchDate}
            setMixBatchDate={setMixBatchDate}
            mixBatchesByDate={mixBatchesByDate}
            mixBatchesByDateLoading={mixBatchesByDateLoading}
            mixBatchPrintRef={mixBatchPrintRef}
            reportCategories={reportCategories}
            reportSuppliers={factorySuppliers}
            reportAllocations={reportAllocations}
            reportLoading={reportLoading}
            formatDisplayDate={formatDisplayDate}
          />
        </section>
      </div>

      <FixedProductionPlannerDialog
        open={fixedPlannerOpen}
        onOpenChange={setFixedPlannerOpen}
        rawStock={rawStock || []}
        rawStockLoading={rawStockLoading}
        rawStockError={rawStockError}
        suppliers={factorySuppliers}
        suppliersLoading={suppliersLoading}
        suppliersError={suppliersError}
      />

      <CreateMixBatchDialog
        open={createMixBatchOpen}
        onOpenChange={setCreateMixBatchOpen}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
          queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
        }}
      />

      <EditMixBatchDialog
        batch={editBatch}
        open={editBatch !== null}
        onOpenChange={(open) => {
          if (!open) setEditBatch(null);
        }}
      />

      <OffloadDialog
        open={offloadDialogOpen}
        onOpenChange={setOffloadDialogOpen}
        availableContainers={availableContainers}
        factorySuppliers={factorySuppliers}
        ledgerAccounts={ledgerAccounts}
        offloadMutation={offloadMutation}
        wrapAdminAction={wrapAdminAction}
        mixBatches={mixBatches || []}
      />

      <StockAdjustmentDialog
        open={adjustDialogOpen}
        onOpenChange={setAdjustDialogOpen}
        adjustingRow={adjustingRow}
        isNewMaterial={adjIsNewMaterial}
        factorySuppliers={factorySuppliers}
        createAdjustmentMutation={createAdjustmentMutation}
        wrapAdminAction={wrapAdminAction}
      />

      <DeductStockDialog
        open={deductDialogOpen}
        onOpenChange={setDeductDialogOpen}
        deductingRow={deductingRow}
        deductReceivedMutation={deductReceivedMutation}
        wrapAdminAction={wrapAdminAction}
      />

      <AddToBatchDialog
        open={addToBatchOpen}
        onOpenChange={setAddToBatchOpen}
        addToBatchSource={addToBatchSource}
        setAddToBatchSource={setAddToBatchSource}
        mixBatches={mixBatches || []}
        rawStock={rawStock || []}
        addToBatchMutation={addToBatchMutation}
        wrapAdminAction={wrapAdminAction}
      />

      <SupplierCategoriesDialog open={categoriesDialogOpen} onClose={() => setCategoriesDialogOpen(false)} />

      {AdminDialog}
    </div>
  );
}
