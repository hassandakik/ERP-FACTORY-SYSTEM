import { deletedItemsText } from "@/i18n/catalog/deleted-items";
// Extracted from ./useDeletedItemsState.ts

export interface DeletedItem {
  id: number;
  type: string;
  name: string;
  code: string;
  accountType?: string;
  deletedAt: string;
  amount?: number;
  date?: string;
  locationName?: string;
  voucherType?: string;
}

export interface DeletedItemsResponse {
  locations: DeletedItem[];
  stockItems: DeletedItem[];
  stockGroups: DeletedItem[];
  ledgerAccounts: DeletedItem[];
  employees: DeletedItem[];
  customers: DeletedItem[];
  suppliers: DeletedItem[];
  bankAccounts: DeletedItem[];
  vouchers: DeletedItem[];
  orphanedPosSales: DeletedItem[];
  factoryCategories?: DeletedItem[];
  factoryBaleProducts?: DeletedItem[];
  factoryContainers?: DeletedItem[];
  factoryRawStock?: DeletedItem[];
  factoryRawMaterialAdjustments?: DeletedItem[];
  factoryMixBatches?: DeletedItem[];
  factoryBales?: DeletedItem[];
  customerProformas?: DeletedItem[];
  customerOrders?: DeletedItem[];
  totalCount: number;
}

export const typeLabels: Record<string, string> = {
  get location() {
    return deletedItemsText("deleted-items.location");
  },
  get stockItem() {
    return deletedItemsText("deleted-items.stockItem");
  },
  get stockGroup() {
    return deletedItemsText("deleted-items.stockGroup");
  },
  get ledgerAccount() {
    return deletedItemsText("deleted-items.ledgerAccount");
  },
  get employee() {
    return deletedItemsText("deleted-items.employee");
  },
  get customer() {
    return deletedItemsText("deleted-items.customer");
  },
  get supplier() {
    return deletedItemsText("deleted-items.supplier");
  },
  get bankAccount() {
    return deletedItemsText("deleted-items.bankAccount");
  },
  get voucher() {
    return deletedItemsText("deleted-items.voucher");
  },
  get orphanedPosSale() {
    return deletedItemsText("deleted-items.orphanedPosSale");
  },
  get factoryCategory() {
    return deletedItemsText("deleted-items.factoryCategory");
  },
  get factoryBaleProduct() {
    return deletedItemsText("deleted-items.baleProduct");
  },
  get factoryContainer() {
    return deletedItemsText("deleted-items.container");
  },
  get factoryRawStock() {
    return deletedItemsText("deleted-items.rawStockReceipt");
  },
  get factoryRawMaterialAdjustment() {
    return deletedItemsText("deleted-items.rawMaterialAdjustment");
  },
  get factoryMixBatch() {
    return deletedItemsText("deleted-items.mixBatch");
  },
  get factoryBale() {
    return deletedItemsText("deleted-items.bale");
  },
  get customerProforma() {
    return deletedItemsText("deleted-items.proformaInvoice");
  },
  get customerOrder() {
    return deletedItemsText("deleted-items.customerInvoiceOrder");
  },
};
