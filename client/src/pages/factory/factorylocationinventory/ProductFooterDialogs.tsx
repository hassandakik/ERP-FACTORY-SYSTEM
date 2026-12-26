import type { DesignColorOption } from "@/hooks/useLabelDesignColors";
import type { LabelData } from "@/lib/labelHtml";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileText, Zap } from "lucide-react";

import { FinalizeProformaDialog } from "../factory-location-inventory/dialogs/FinalizeProformaDialog";
import { PrintBarcodesDialog } from "../factory-location-inventory/dialogs/PrintBarcodesDialog";
import { RemoveBalesDialog } from "../factory-location-inventory/dialogs/RemoveBalesDialog";
import { RenameLocationDialog } from "../factory-location-inventory/dialogs/RenameLocationDialog";
import { StockOverloadWarningDialog } from "../factory-location-inventory/dialogs/StockOverloadWarningDialog";
import type { useFactoryLocationInventory } from "./FactoryLocationInventoryModel";
import { phoneActionBarClasses } from "@/components/ui/phone-action-bar";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

type FactoryLocationInventoryModel = ReturnType<typeof useFactoryLocationInventory>;

export function FactoryLocationInventoryProductFooterDialogs({
  inventory,
}: {
  inventory: FactoryLocationInventoryModel;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    bulkCreateMutation,
    colors,
    canChangeExistingRecords,
    canCreateProforma,
    deleteDialogOpen,
    deleteProduct,
    editingProformaId,
    fmt,
    formatAmount,
    grandTotal,
    handleDoPrint,
    handleFinalize,
    handleSaveProforma,
    openBrowserReprintLabels,
    overloadWarning,
    proformaAutoSave,
    proformaMode,
    removeBalesMutation,
    renameDialogOpen,
    renameInput,
    renameLocationMutation,
    renamingLocation,
    replaceLinesMutation,
    reprintBales,
    reprintDesignPickerOpen,
    reprintDialogOpen,
    reprintLoading,
    reprintPendingLabels,
    reprintProduct,
    selectedLocation,
    selections,
    setDeleteDialogOpen,
    setDeleteProduct,
    setOverloadWarning,
    setRenameDialogOpen,
    setRenameInput,
    setReprintBales,
    setReprintDesignPickerOpen,
    setReprintDialogOpen,
    setReprintProduct,
    totalSelectedBales,
    totalSelectedKg,
  } = inventory;

  return (
    <>
      {proformaMode && selections.size > 0 && (
        <div data-phone-action-bar="true" className={cn(phoneActionBarClasses, "px-4")}>
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <Badge variant="secondary" className="text-sm">
                {tNode("factory-stock.items2", { size: selections.size })}
              </Badge>
              <span className="text-sm font-mono font-medium">
                {tNode("factory-stock.bales7", { totalSelectedBales })}
              </span>
              <span className="text-sm font-mono text-muted-foreground">{fmt(totalSelectedKg)} KG</span>
              <span className="text-sm font-mono text-muted-foreground">
                {tNode("factory-stock.total3", { grandTotal: formatAmount(grandTotal) })}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {editingProformaId && proformaAutoSave && (
                <span className="text-xs text-success-soft-foreground flex items-center gap-1">
                  <Zap className="h-3.5 w-3.5 fill-green-500" />
                  {replaceLinesMutation.isPending ? t("factory-stock.saving") : t("factory-stock.autoSaving")}
                </span>
              )}
              {(editingProformaId ? canChangeExistingRecords : canCreateProforma) && (
                <Button
                  onClick={editingProformaId ? handleSaveProforma : handleFinalize}
                  disabled={(bulkCreateMutation.isPending || replaceLinesMutation.isPending) && !!editingProformaId}
                  data-testid="button-finalize-proforma-bar"
                >
                  <FileText className="h-4 w-4 me-1" />
                  {editingProformaId ? t("factory-stock.updateProforma") : t("factory-stock.finalizeProforma")}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <FinalizeProformaDialog proforma={inventory} chosenItems={Array.from(selections.values())} />

      <StockOverloadWarningDialog overloadWarning={overloadWarning} setOverloadWarning={setOverloadWarning} />

      <RemoveBalesDialog
        deleteDialogOpen={deleteDialogOpen}
        deleteProduct={deleteProduct}
        removeBalesMutation={removeBalesMutation}
        selectedLocation={selectedLocation}
        setDeleteDialogOpen={setDeleteDialogOpen}
        setDeleteProduct={setDeleteProduct}
      />

      <PrintBarcodesDialog
        handleDoPrint={handleDoPrint}
        reprintBales={reprintBales}
        reprintDialogOpen={reprintDialogOpen}
        reprintLoading={reprintLoading}
        reprintProduct={reprintProduct}
        selectedLocation={selectedLocation}
        setReprintBales={setReprintBales}
        setReprintDialogOpen={setReprintDialogOpen}
        setReprintProduct={setReprintProduct}
      />

      <Dialog open={reprintDesignPickerOpen} onOpenChange={setReprintDesignPickerOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("factory-stock.chooseLabelDesign")}</DialogTitle>
            <DialogDescription>{t("factory-stock.pickTheBrandingFor")}</DialogDescription>
          </DialogHeader>
          <LabelDesignChoices
            colors={colors}
            setReprintDesignPickerOpen={setReprintDesignPickerOpen}
            openBrowserReprintLabels={openBrowserReprintLabels}
            reprintPendingLabels={reprintPendingLabels}
          />
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setReprintDesignPickerOpen(false);
                openBrowserReprintLabels(reprintPendingLabels, NO_LABEL_BRANDING);
              }}
              data-testid="button-inv-design-none"
            >
              {t("factory-stock.noBranding")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => setReprintDesignPickerOpen(false)}
              data-testid="button-inv-design-cancel"
            >
              {t("factory-stock.cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RenameLocationDialog
        renameDialogOpen={renameDialogOpen}
        renameInput={renameInput}
        renameLocationMutation={renameLocationMutation}
        renamingLocation={renamingLocation}
        setRenameDialogOpen={setRenameDialogOpen}
        setRenameInput={setRenameInput}
      />
    </>
  );
}

function LabelDesignChoices({
  colors,
  setReprintDesignPickerOpen,
  openBrowserReprintLabels,
  reprintPendingLabels,
}: {
  colors: DesignColorOption[];
  setReprintDesignPickerOpen: (open: boolean) => void;
  openBrowserReprintLabels: (labels: LabelData[], design: string) => void;
  reprintPendingLabels: LabelData[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2 py-2">
      {colors.map((option) => (
        <Button
          key={option.value}
          variant="outline"
          onClick={() => {
            setReprintDesignPickerOpen(false);
            openBrowserReprintLabels(reprintPendingLabels, option.value);
          }}
          data-testid={`button-inv-design-${option.value}`}
        >
          <span
            className="inline-block h-2.5 w-2.5 rounded-full me-2 shrink-0 border border-border/50"
            style={{ background: option.color }}
          />
          {option.label}
        </Button>
      ))}
    </div>
  );
}
