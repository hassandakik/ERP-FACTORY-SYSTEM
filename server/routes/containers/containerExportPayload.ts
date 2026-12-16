import type { ContainerOffload, ContainerOffloadItem, PurchaseOrder, poLineItems } from "@shared/schema";

// Payload builders for the single-container JSON export. Cost fields are null
// unless the user may export ERP container costs.

type ExportStockRow = { id: number; code: string | null; name: string };
type PoLineItem = typeof poLineItems.$inferSelect;

/** Each purchase order with its line items, cost fields hidden without cost access. */
export function exportPurchaseOrders(input: {
  purchaseOrders: PurchaseOrder[];
  allPoLineItems: PoLineItem[];
  stockMap: Map<number, ExportStockRow>;
  includeCosts: boolean;
}) {
  const { purchaseOrders, allPoLineItems, stockMap, includeCosts } = input;
  const lineItemsByPO = new Map<number, typeof allPoLineItems>();
  for (const li of allPoLineItems) {
    const poId = li.poId;
    const arr = lineItemsByPO.get(poId) || [];
    arr.push(li);
    lineItemsByPO.set(poId, arr);
  }

  const posWithItems = purchaseOrders.map((po) => {
    const lineItemsForPO = lineItemsByPO.get(po.id) || [];
    return {
      poNumber: po.poNumber,
      currency: po.currency,
      itemsTotal: includeCosts ? po.itemsTotal : null,
      freight: includeCosts ? po.freight : null,
      surcharge: includeCosts ? po.surcharge : null,
      fumigation: includeCosts ? po.fumigation : null,
      documentCharges: includeCosts ? po.documentCharges : null,
      discount: includeCosts ? po.discount : null,
      otherCharges: includeCosts ? po.otherCharges : null,
      status: po.status,
      lineItems: lineItemsForPO.map((item) => {
        const stockItem = item.stockItemId ? stockMap.get(item.stockItemId) : null;
        return {
          stockItemCode: stockItem?.code || "",
          stockItemName: stockItem?.name || item.itemName,
          quantity: item.quantity,
          rate: includeCosts ? item.rate : null,
          lineTotal: includeCosts ? item.lineTotal : null,
        };
      }),
    };
  });
  return posWithItems;
}

/** The legacy offload record and its items, cost fields hidden without cost access. */
export function exportOffloadDetails(input: {
  offloadRecord: ContainerOffload;
  offloadItems: ContainerOffloadItem[];
  stockMap: Map<number, ExportStockRow>;
  includeCosts: boolean;
  location: { name: string } | undefined;
}) {
  const { offloadRecord, offloadItems, stockMap, includeCosts, location } = input;
  return {
    locationName: location?.name || "",
    duties: includeCosts ? offloadRecord.duties : null,
    officeCharges: includeCosts ? offloadRecord.officeCharges : null,
    transferCharges: includeCosts ? offloadRecord.transferCharges : null,
    transportFees: includeCosts ? offloadRecord.transportFees : null,
    totalCharges: includeCosts ? offloadRecord.totalCharges : null,
    totalBales: offloadRecord.totalBales,
    additionalCostPerBale: includeCosts ? offloadRecord.additionalCostPerBale : null,
    offloadedAt: offloadRecord.offloadedAt,
    offloadItems: offloadItems.map((item) => {
      const stockItem = item.stockItemId ? stockMap.get(item.stockItemId) : null;
      return {
        stockItemCode: stockItem?.code || "",
        stockItemName: stockItem?.name || "",
        quantity: item.quantity,
        rate: includeCosts ? item.rate : null,
        totalValue: includeCosts ? item.totalValue : null,
      };
    }),
  };
}
