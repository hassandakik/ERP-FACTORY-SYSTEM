// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import type { ClientErrorLike } from "@/lib/clientError";
import { type SetStateAction, type Dispatch, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MinusCircle, PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Location, StockItem } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export { useAssignCategoryDialog, AssignCategoryDialog } from "./AssignCategoryDialog";
type AdjustType = "add" | "subtract";

export function useAdjustStockDialog(locations: Location[]) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [stockItemId, setStockItemId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [type, setType] = useState<AdjustType>("add");

  const { data: allStockItems = [], refetch: refetchAllItems } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.list.path],
    enabled: false,
    staleTime: 5 * 60 * 1000,
  });

  const adjustStockMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: { stockItemId: number; locationId: number; quantity: number; type: AdjustType }) =>
      apiRequest("POST", STOCK_ITEMS_PATHS.quickAdjust, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setOpen(false);
      setStockItemId("");
      setLocationId("");
      setQuantity("");
      setType("add");
      toast({ title: t("stock-items.updated"), description: t("stock-items.stockAdjustedSuccessfully") });
    },
    onError: (error: ClientErrorLike) => {
      if (error.name === "OfflineQueued") {
        setOpen(false);
        setStockItemId("");
        setLocationId("");
        setQuantity("");
        setType("add");
        return;
      }
      if (error._handledGlobally) return;
      toast({
        title: t("stock-items.updateFailed2"),
        description: error.message || t("stock-items.failedToAdjustStock"),
        variant: "destructive",
      });
    },
  });

  const submit = () => {
    if (!stockItemId || !locationId || !quantity) {
      toast({
        title: t("stock-items.missingInformation"),
        description: t("stock-items.pleaseFillInAll"),
        variant: "destructive",
      });
      return;
    }
    const parsed = parseFloat(quantity);
    if (isNaN(parsed) || parsed <= 0) {
      toast({
        title: t("stock-items.validationFailed"),
        description: t("stock-items.pleaseEnterAValid"),
        variant: "destructive",
      });
      return;
    }
    adjustStockMutation.mutate({
      stockItemId: parseInt(stockItemId),
      locationId: parseInt(locationId),
      quantity: parsed,
      type,
    });
  };

  return {
    open: () => {
      void refetchAllItems();
      setOpen(true);
    },
    dialogProps: {
      open,
      onOpenChange: setOpen,
      allStockItems,
      locations,
      form: { stockItemId, locationId, quantity, type },
      setStockItemId,
      setLocationId,
      setQuantity,
      setType,
      saving: adjustStockMutation.isPending,
      submit,
    },
  };
}

export function AdjustStockDialog({
  open,
  onOpenChange,
  allStockItems,
  locations,
  form,
  setStockItemId,
  setLocationId,
  setQuantity,
  setType,
  saving,
  submit,
}: ReturnType<typeof useAdjustStockDialog>["dialogProps"]) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-adjust-stock">
        <DialogHeader>
          <DialogTitle>{t("stock-items.adjustStockManually")}</DialogTitle>
          <DialogDescription>{t("stock-items.addOrSubtractQuantity")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>{t("stock-items.stockItem")}</Label>
            <Select value={form.stockItemId} onValueChange={setStockItemId}>
              <SelectTrigger aria-label={t("stock-items.stockItem")} data-testid="select-adjust-stock-item">
                <SelectValue placeholder={t("stock-items.selectStockItem")} />
              </SelectTrigger>
              <SelectContent>
                {allStockItems.map((item) => (
                  <SelectItem key={item.id} value={item.id.toString()}>
                    {item.code} - {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{t("stock-items.location2")}</Label>
            <Select value={form.locationId} onValueChange={setLocationId}>
              <SelectTrigger aria-label={t("stock-items.location2")} data-testid="select-adjust-location">
                <SelectValue placeholder={t("stock-items.selectLocation2")} />
              </SelectTrigger>
              <SelectContent>
                {locations.map((location) => (
                  <SelectItem key={location.id} value={location.id.toString()}>
                    {location.code} - {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>{t("stock-items.adjustmentType")}</Label>
            <AdjustmentTypeButtons form={form} setType={setType} />
          </div>
          <div className="space-y-2">
            <Label>{t("stock-items.quantity")}</Label>
            <NumericInput
              min="0"
              step="0.01"
              value={form.quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder={t("stock-items.enterQuantity")}
              data-testid="input-adjust-quantity"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-adjust-cancel">
            {t("stock-items.cancel")}
          </Button>
          <Button onClick={submit} disabled={saving} data-testid="button-adjust-confirm">
            {saving
              ? t("stock-items.adjusting")
              : t(form.type === "add" ? "stock-items.addStock" : "stock-items.subtractStock")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustmentTypeButtons({
  form,
  setType,
}: {
  form: { stockItemId: string; locationId: string; quantity: string; type: AdjustType };
  setType: Dispatch<SetStateAction<AdjustType>>;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        variant={form.type === "add" ? "default" : "outline"}
        className="flex-1 gap-2"
        onClick={() => setType("add")}
        data-testid="button-adjust-add"
      >
        <PlusCircle className="h-4 w-4" /> {t("stock-items.add2")}
      </Button>
      <Button
        type="button"
        variant={form.type === "subtract" ? "destructive" : "outline"}
        className="flex-1 gap-2"
        onClick={() => setType("subtract")}
        data-testid="button-adjust-subtract"
      >
        <MinusCircle className="h-4 w-4" /> {t("stock-items.subtract")}
      </Button>
    </div>
  );
}
