import { errorToast } from "@/lib/errorToast";
import type { Dispatch, SetStateAction } from "react";
import { useToast } from "@/hooks/use-toast";
import { formatQuantity } from "@/lib/format";
import type { Location, LocationSummaryResponse, OrderItem, StockItemOption } from "../stocktransferorder/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog } from "@/i18n/catalog/stock-transfer-order";

type UseMobileOrderItemAdderInput = {
  mobileSelectedItemId: number | null;
  mobileSourceLocationId: number | null;
  mobileQty: string;
  stockItems: StockItemOption[];
  locations: Location[];
  summaryData: LocationSummaryResponse | undefined;
  orderItems: OrderItem[];
  setOrderItems: Dispatch<SetStateAction<OrderItem[]>>;
  setMobileQty: Dispatch<SetStateAction<string>>;
  setMobileSelectedItemId: Dispatch<SetStateAction<number | null>>;
  setMobileSheetOpen: Dispatch<SetStateAction<boolean>>;
};

export function useMobileOrderItemAdder({
  mobileSelectedItemId,
  mobileSourceLocationId,
  mobileQty,
  stockItems,
  locations,
  summaryData,
  orderItems,
  setOrderItems,
  setMobileQty,
  setMobileSelectedItemId,
  setMobileSheetOpen,
}: UseMobileOrderItemAdderInput) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const { toast } = useToast();

  return () => {
    if (!mobileSelectedItemId || !mobileSourceLocationId) {
      toast({ title: t("stock-transfer-order.selectAStockItem"), variant: "destructive" });
      return;
    }

    const quantity = parseFloat(mobileQty);
    if (!(quantity > 0)) {
      toast({ title: t("stock-transfer-order.enterAValidQuantity"), variant: "destructive" });
      return;
    }

    const stockItem = stockItems.find((item) => item.id === mobileSelectedItemId);
    const sourceLocation = locations.find((location) => location.id === mobileSourceLocationId);
    if (!stockItem || !sourceLocation) return;

    const availability = lookupAvailability(summaryData, mobileSelectedItemId, mobileSourceLocationId);
    const hasAvailabilityData = availability !== undefined;
    const rate = availability?.rate ?? 0;
    const availableQty = availability?.quantity ?? 0;
    if (hasAvailabilityData && availableQty <= 0) {
      const names = { name: stockItem.name, name2: sourceLocation.name };
      toast(errorToast(t("stock-transfer-order.noStock"), t("stock-transfer-order.hasNoAvailableStock", names)));
      return;
    }

    const existingIndex = orderItems.findIndex(
      (item) => item.stockItemId === mobileSelectedItemId && item.sourceLocationId === mobileSourceLocationId
    );
    const currentAllocated = orderItems[existingIndex]?.quantity ?? 0;
    const totalAfterAdd = currentAllocated + quantity;

    if (hasAvailabilityData && totalAfterAdd > availableQty) {
      const amounts = {
        value: formatQuantity(availableQty - currentAllocated, 0),
        availableQty: formatQuantity(availableQty, 0),
        currentAllocated: formatQuantity(currentAllocated, 0),
      };
      toast(
        errorToast(t("stock-transfer-order.exceedsAvailableStock2"), t("stock-transfer-order.canAddUpTo", amounts))
      );
      return;
    }

    setOrderItems(
      withAddedQuantity(orderItems, existingIndex, {
        stockItemId: stockItem.id,
        stockItemName: stockItem.name,
        stockItemCode: stockItem.code,
        uom: stockItem.uom,
        sourceLocationId: sourceLocation.id,
        sourceLocationName: sourceLocation.name,
        quantity,
        availableQty: hasAvailabilityData ? availableQty : quantity,
        rate,
      })
    );
    setMobileQty("");
    setMobileSelectedItemId(null);
    setMobileSheetOpen(false);
    const added = { quantity: formatQuantity(quantity, 0), uom: stockItem.uom, name: stockItem.name };
    toast({ title: t("stock-transfer-order.addedToOrder"), description: t("stock-transfer-order.of", added) });
  };
}

function lookupAvailability(summary: LocationSummaryResponse | undefined, itemId: number, locationId: number) {
  for (const group of summary?.stockGroups ?? []) {
    const item = group.items.find((candidate) => candidate.id === itemId);
    if (item) return item.locationData[locationId] ?? { rate: 0, quantity: 0 };
  }
  return undefined;
}

/** The order with the line added, or with its quantity added to the line that is already there. */
function withAddedQuantity(orderItems: OrderItem[], existingIndex: number, added: OrderItem): OrderItem[] {
  const updated = [...orderItems];
  const existing = updated[existingIndex];
  if (existing) updated[existingIndex] = { ...existing, quantity: existing.quantity + added.quantity };
  else updated.push(added);
  return updated.sort((left, right) => left.sourceLocationName.localeCompare(right.sourceLocationName));
}
