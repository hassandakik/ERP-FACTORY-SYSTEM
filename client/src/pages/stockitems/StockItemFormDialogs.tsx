// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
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
import type { Location, StockCategory, StockItem } from "./types";
import type { StockItemSelection } from "./stockItemsFeatureTypes";
import { invalidateStockItemLists } from "./DeleteStockItemsDialog";

type AdjustType = "add" | "subtract";

export function useAdjustStockDialog(locations: Location[]) {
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
      toast({ title: "Updated", description: "Stock adjusted successfully" });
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
      toast({ title: "Update failed", description: error.message || "Failed to adjust stock", variant: "destructive" });
    },
  });

  const submit = () => {
    if (!stockItemId || !locationId || !quantity) {
      toast({ title: "Missing information", description: "Please fill in all fields", variant: "destructive" });
      return;
    }
    const parsed = parseFloat(quantity);
    if (isNaN(parsed) || parsed <= 0) {
      toast({
        title: "Validation failed",
        description: "Please enter a valid quantity greater than 0",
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-adjust-stock">
        <DialogHeader>
          <DialogTitle>Adjust Stock Manually</DialogTitle>
          <DialogDescription>Add or subtract quantity from a stock item at a specific location</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Stock Item</Label>
            <Select value={form.stockItemId} onValueChange={setStockItemId}>
              <SelectTrigger aria-label="Stock Item" data-testid="select-adjust-stock-item">
                <SelectValue placeholder="Select stock item..." />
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
            <Label>Location</Label>
            <Select value={form.locationId} onValueChange={setLocationId}>
              <SelectTrigger aria-label="Location" data-testid="select-adjust-location">
                <SelectValue placeholder="Select location..." />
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
            <Label>Adjustment Type</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={form.type === "add" ? "default" : "outline"}
                className="flex-1 gap-2"
                onClick={() => setType("add")}
                data-testid="button-adjust-add"
              >
                <PlusCircle className="h-4 w-4" /> Add (+)
              </Button>
              <Button
                type="button"
                variant={form.type === "subtract" ? "destructive" : "outline"}
                className="flex-1 gap-2"
                onClick={() => setType("subtract")}
                data-testid="button-adjust-subtract"
              >
                <MinusCircle className="h-4 w-4" /> Subtract (-)
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Quantity</Label>
            <NumericInput
              min="0"
              step="0.01"
              value={form.quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Enter quantity..."
              data-testid="input-adjust-quantity"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-adjust-cancel">
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving} data-testid="button-adjust-confirm">
            {saving ? "Adjusting..." : `${form.type === "add" ? "Add" : "Subtract"} Stock`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function useAssignCategoryDialog(selection: StockItemSelection, stockCategories: StockCategory[]) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [pendingCategoryId, setPendingCategoryId] = useState("");
  const assignCategoryMutation = useMutation({
    mutationFn: async ({ ids, categoryId }: { ids: number[]; categoryId: number | null }) =>
      apiRequest("POST", STOCK_ITEMS_PATHS.bulkAssignCategory, { ids, categoryId }),
    onSuccess: () => {
      invalidateStockItemLists();
      selection.clear();
      setOpen(false);
      setPendingCategoryId("");
      toast({ title: "Updated", description: "Category assigned successfully" });
    },
    onError: (error: ClientErrorLike) => {
      if (error._handledGlobally) return;
      toast({
        title: "Update failed",
        description: error.message || "Failed to assign category",
        variant: "destructive",
      });
    },
  });
  return {
    open: () => {
      setPendingCategoryId("");
      setOpen(true);
    },
    dialogProps: {
      open,
      onOpenChange: setOpen,
      count: selection.selectedIds.length,
      stockCategories,
      pendingCategoryId,
      setPendingCategoryId,
      saving: assignCategoryMutation.isPending,
      onAssign: () => {
        const categoryId = pendingCategoryId === "" ? null : parseInt(pendingCategoryId);
        assignCategoryMutation.mutate({ ids: selection.selectedIds, categoryId });
      },
    },
  };
}

export function AssignCategoryDialog({
  open,
  onOpenChange,
  count,
  stockCategories,
  pendingCategoryId,
  setPendingCategoryId,
  saving,
  onAssign,
}: ReturnType<typeof useAssignCategoryDialog>["dialogProps"]) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-assign-category">
        <DialogHeader>
          <DialogTitle>Assign Category</DialogTitle>
          <DialogDescription>
            Choose a category to assign to the {count} selected {count === 1 ? "item" : "items"}.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <Label className="mb-2 block">Category</Label>
          <Select value={pendingCategoryId} onValueChange={setPendingCategoryId}>
            <SelectTrigger aria-label="Category" data-testid="select-assign-category">
              <SelectValue placeholder="Select a category..." />
            </SelectTrigger>
            <SelectContent>
              {stockCategories.map((category) => (
                <SelectItem key={category.id} value={category.id.toString()}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-assign-category">
            Cancel
          </Button>
          <Button
            onClick={onAssign}
            disabled={pendingCategoryId === "" || saving}
            data-testid="button-confirm-assign-category"
          >
            {saving ? "Saving..." : "Assign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
