import { type DaybookPreparationSelection, type OfflinePreparationSelections } from "./offlinePreparationSelections";

type SingleCapture = OfflinePreparationSelections["singleCapture"];
export function captureWithDefaults(input: Partial<OfflinePreparationSelections>): SingleCapture {
  const legacyDefaults: Partial<OfflinePreparationSelections["singleCapture"]> = {
    salesSummary: null,
    openingStockLocationIds: null,
    transferHistory: null,
    stockInSales: null,
    itemMarket: null,
    stockQueryPage: null,
    offloadSearch: null,
    locationStockMovements: null,
    ledgerMonthly: null,
    ledgerPeriod: null,
    posDaybook: null,
  };
  return input.singleCapture
    ? { ...legacyDefaults, ...input.singleCapture }
    : {
        containers: false,
        accounts: false,
        parties: false,
        posCustomers: false,
        priceListLocationId: null,
        combinedInventory: false,
        netPositionToDate: null,
        netProfitStartDate: null,
        netProfitEndDate: null,
        supplierProfit: null,
        salesComparison: null,
        salesSummary: null,
        openingStockLocationIds: null,
        transferHistory: null,
        stockInSales: null,
        itemMarket: null,
        stockQueryPage: null,
        offloadSearch: null,
        locationStockMovements: null,
        ledgerMonthly: null,
        ledgerPeriod: null,
        posDaybook: null,
      };
}

export function validPreparationDuration(
  scope: DaybookPreparationSelection,
  salesDetail: OfflinePreparationSelections["salesDetail"],
  singleCapture: SingleCapture
) {
  const days = (Date.parse(scope.endDate) - Date.parse(scope.startDate)) / 86_400_000;
  const salesDetailDays = (Date.parse(salesDetail.endDate) - Date.parse(salesDetail.startDate)) / 86_400_000;
  const transferDays = singleCapture.transferHistory
    ? (Date.parse(singleCapture.transferHistory.endDate) - Date.parse(singleCapture.transferHistory.startDate)) /
      86_400_000
    : 0;
  const stockInSalesDays = singleCapture.stockInSales
    ? (Date.parse(singleCapture.stockInSales.endDate) - Date.parse(singleCapture.stockInSales.startDate)) / 86_400_000
    : 0;
  const itemMarketDays = singleCapture.itemMarket
    ? (Date.parse(singleCapture.itemMarket.endDate) - Date.parse(singleCapture.itemMarket.startDate)) / 86_400_000
    : 0;
  return (
    days <= 366 && salesDetailDays <= 366 && transferDays <= 366 && stockInSalesDays <= 366 && itemMarketDays <= 366
  );
}

export function invalidInventorySelection(inventory: OfflinePreparationSelections["inventory"]) {
  return (
    typeof inventory.enabled !== "boolean" ||
    (inventory.locationId !== null && (!Number.isSafeInteger(inventory.locationId) || inventory.locationId <= 0)) ||
    ![100, 250].includes(inventory.pageSize)
  );
}
