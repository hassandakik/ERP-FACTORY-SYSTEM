import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { LoadingState } from "@/components/ui/page-state";
import { useStockItemEditDialogState, type StockItemEditDialogProps } from "./useStockItemEditDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export function StockItemEditDialog({ open, onOpenChange, stockItemId }: StockItemEditDialogProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const {
    setShowDeleteDialog,
    showDeleteDialog,
    code,
    setCode,
    name,
    setName,
    barcode,
    setBarcode,
    uom,
    setUom,
    stockGroupId,
    setStockGroupId,
    sellingPrice,
    setSellingPrice,
    active,
    setActive,
    isLoading,
    stockItem,
    stockGroups,
    updateMutation,
    deleteMutation,
    handleSave,
    handleDelete,
  } = useStockItemEditDialogState({ open, onOpenChange, stockItemId });

  if (isLoading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <LoadingState className="py-8" />
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle data-testid="text-dialog-title">{t("stock-items.editStockItem")}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="code">{t("stock-items.code")}</Label>
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} data-testid="input-code" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="name">{t("stock-items.name")}</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} data-testid="input-name" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="barcode">{t("stock-items.barcode")}</Label>
                <Input
                  id="barcode"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  data-testid="input-barcode"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="uom">{t("stock-items.unitMeasure")}</Label>
                <Input id="uom" value={uom} onChange={(e) => setUom(e.target.value)} data-testid="input-uom" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="stockGroup">{t("stock-items.stockGroup")}</Label>
                {!stockGroupId && <p className="text-xs text-destructive">{t("stock-items.itemMustAssigned")}</p>}
                <Select
                  value={stockGroupId?.toString() || ""}
                  onValueChange={(value) => setStockGroupId(parseInt(value))}
                >
                  <SelectTrigger id="stockGroup" data-testid="select-stock-group">
                    <SelectValue placeholder={t("stock-items.selectStockGroup")} />
                  </SelectTrigger>
                  <SelectContent>
                    {stockGroups.map((group) => (
                      <SelectItem key={group.id} value={group.id.toString()}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="sellingPrice">{t("stock-items.sellingPrice")}</Label>
                <NumericInput
                  id="sellingPrice"
                  step="0.01"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  data-testid="input-selling-price"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch id="active" checked={active} onCheckedChange={setActive} data-testid="switch-active" />
              <Label htmlFor="active">{t("stock-items.active")}</Label>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="destructive"
              onClick={() => setShowDeleteDialog(true)}
              className="me-auto gap-2"
              data-testid="button-delete"
            >
              <Trash2 className="h-4 w-4" />
              {t("stock-items.delete")}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel">
              {t("stock-items.cancel")}
            </Button>
            <Button onClick={handleSave} disabled={updateMutation.isPending} data-testid="button-save">
              {updateMutation.isPending ? t("stock-items.saving") : t("stock-items.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("stock-items.deleteStockItem")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("stock-items.sureWantDeleteStock")}
              {stockItem && (
                <div className="mt-2 p-2 bg-muted rounded-sm text-sm">
                  <strong>{stockItem.code}</strong> - {stockItem.name}
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-delete-cancel">{t("stock-items.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="button-delete-confirm"
            >
              {deleteMutation.isPending ? t("stock-items.deleting") : t("stock-items.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
