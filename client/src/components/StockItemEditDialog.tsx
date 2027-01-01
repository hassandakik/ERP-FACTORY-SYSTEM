import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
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
import { editValues, useStockItemEditDialogState, type StockItemEditDialogProps } from "./useStockItemEditDialogState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormNumberField, FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { FormField, FormItem, FormLabel, FormControl } from "@/components/ui/form";

export function StockItemEditDialog({ open, onOpenChange, stockItemId }: StockItemEditDialogProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const {
    setShowDeleteDialog,
    showDeleteDialog,
    form,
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
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        form={form}
        resetValues={() => editValues(stockItem)}
        onSubmit={handleSave}
        otherErrors="caller"
        title={<span data-testid="text-dialog-title">{t("stock-items.editStockItem")}</span>}
        submit={{ label: t("stock-items.save"), pendingLabel: t("stock-items.saving"), testId: "button-save" }}
        cancel={{ label: t("stock-items.cancel"), testId: "button-cancel" }}
        pending={updateMutation.isPending}
        extraActions={
          <Button
            type="button"
            variant="destructive"
            onClick={() => setShowDeleteDialog(true)}
            className="me-auto gap-2"
            data-testid="button-delete"
          >
            <Trash2 className="h-4 w-4" />
            {t("stock-items.delete")}
          </Button>
        }
        contentClassName="max-w-2xl"
      >
        <StockItemEditFields form={form} stockGroups={stockGroups} />
      </FormDialog>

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

function StockItemEditFields({
  form,
  stockGroups,
}: Pick<ReturnType<typeof useStockItemEditDialogState>, "form" | "stockGroups">) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { control } = form;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormTextField control={control} name="code" label={t("stock-items.code")} testId="input-code" />
        <FormTextField control={control} name="name" label={t("stock-items.name")} testId="input-name" />
        <FormTextField control={control} name="barcode" label={t("stock-items.barcode")} testId="input-barcode" />
        <FormTextField control={control} name="uom" label={t("stock-items.unitMeasure")} testId="input-uom" />
        <FormSelectField
          control={control}
          name="stockGroupId"
          label={t("stock-items.stockGroup")}
          placeholder={t("stock-items.selectStockGroup")}
          options={stockGroups.map((group) => ({ value: group.id.toString(), label: group.name }))}
          description={
            form.watch("stockGroupId") ? undefined : (
              <span className="text-xs text-destructive">{t("stock-items.itemMustAssigned")}</span>
            )
          }
          testId="select-stock-group"
        />
        <FormNumberField
          control={control}
          name="sellingPrice"
          label={t("stock-items.sellingPrice")}
          inputProps={{ step: "0.01" }}
          testId="input-selling-price"
        />
      </div>
      <FormField
        control={control}
        name="active"
        render={({ field }) => (
          <FormItem className="flex items-center gap-2 space-y-0">
            <FormControl>
              <Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-active" />
            </FormControl>
            <FormLabel>{t("stock-items.active")}</FormLabel>
          </FormItem>
        )}
      />
    </>
  );
}
