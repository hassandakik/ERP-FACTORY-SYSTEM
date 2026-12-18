import { useEffect, useState } from "react";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import {
    loadOfflinePreparationSelections,
    saveOfflinePreparationSelections,
    type DaybookPreparationSelection,
} from "@/lib/offline/offlinePreparationSelections";
import { readPreparedInventorySelection } from "@/lib/offline/prepareSelectedInventoryPages";
import { readPreparedDaybookSelection } from "@/lib/offline/prepareSelectedDaybookPages";
import { readPreparedStockItemSelection } from "@/lib/offline/prepareSelectedStockItemPages";
import { readPreparedSalesDetailSelection } from "@/lib/offline/prepareSelectedSalesDetailPages";
import { readPreparedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

const initial = (): DaybookPreparationSelection => ({
  enabled: false,
  startDate: getAppDate(),
  endDate: getAppDate(),
  sort: "desc",
  hideHistoricalOtw: true,
  pageSize: 100,
});

function useScopeFields() {
  const [scope, setScope] = useState<DaybookPreparationSelection>(initial);
  const [inventory, setInventory] = useState({ enabled: true, locationId: "", pageSize: 100 as 100 | 250 });
  const [stockItems, setStockItems] = useState({ enabled: false, search: "", active: "all" as "all" | "true" | "false", pageSize: 100 as 100 | 250 });
  const [salesDetail, setSalesDetail] = useState({ enabled: false, startDate: getAppDate(), endDate: getAppDate(), locationIds: "", stockGroupIds: "", search: "", pageSize: 100 as 25 | 50 | 100 });
  const [singleCapture, setSingleCapture] = useState({ containers: false, accounts: false, parties: false, posCustomers: false, priceListLocationId: "", combinedInventory: false, netPositionToDate: "", netProfitStartDate: "", netProfitEndDate: "" });
  const [supplierProfit, setSupplierProfit] = useState({ enabled: false, supplierId: "", groupId: "", startDate: getAppDate(), endDate: getAppDate(), grouping: "daily" as "daily" | "monthly" | "yearly" });
  const [salesComparison, setSalesComparison] = useState({ enabled: false, companyCodes: "", startDate: getAppDate(), endDate: getAppDate() });
  const [salesSummary, setSalesSummary] = useState({ enabled: false, startDate: getAppDate(), endDate: getAppDate(), grouping: "daily" as "daily" | "monthly" | "yearly", mergeView: false, profitFilter: "all" as "all" | "positive" | "negative", search: "", locationIds: "", stockGroupIds: "" });
  const [openingStock, setOpeningStock] = useState({ enabled: false, locationIds: "" });
  const [transferHistory, setTransferHistory] = useState({ enabled: false, startDate: getAppDate(), endDate: getAppDate() });
  const [stockInSales, setStockInSales] = useState({ enabled: false, startDate: getAppDate(), endDate: getAppDate(), grouping: "daily" as "daily" | "monthly" | "yearly", locationIds: "", stockGroupIds: "", search: "" });
  const [itemMarket, setItemMarket] = useState({ enabled: false, startDate: getAppDate(), endDate: getAppDate(), stockGroupNames: "", search: "" });
  const [stockQueryPage, setStockQueryPage] = useState({ enabled: false, page: "1", search: "" });
  const [offloadSearch, setOffloadSearch] = useState({ enabled: false, query: "" });
  const [locationMovements, setLocationMovements] = useState({ enabled: false, locationId: "", stockItemId: "", year: String(new Date().getFullYear()), month: String(new Date().getMonth() + 1) });
  const [ledgerMonthly, setLedgerMonthly] = useState({ enabled: false, accountId: "", year: String(new Date().getFullYear()) });
  const [ledgerPeriod, setLedgerPeriod] = useState({ enabled: false, accountId: "", year: String(new Date().getFullYear()), month: String(new Date().getMonth() + 1) });
  const [posDaybook, setPosDaybook] = useState({ enabled: false, locationId: "", date: getAppDate() });
  const [saved, setSaved] = useState(false);
  const [inventoryReady, setInventoryReady] = useState<string | null>(null);
  const [daybookReady, setDaybookReady] = useState<string | null>(null);
  const [stockItemsReady, setStockItemsReady] = useState<string | null>(null);
  const [salesDetailReady, setSalesDetailReady] = useState<string | null>(null);
  const [singleCaptureReady, setSingleCaptureReady] = useState<string[]>([]);
  return {
    scope, setScope, inventory, setInventory,
    stockItems, setStockItems, salesDetail, setSalesDetail,
    singleCapture, setSingleCapture, supplierProfit, setSupplierProfit,
    salesComparison, setSalesComparison, salesSummary, setSalesSummary,
    openingStock, setOpeningStock, transferHistory, setTransferHistory,
    stockInSales, setStockInSales, itemMarket, setItemMarket,
    stockQueryPage, setStockQueryPage, offloadSearch, setOffloadSearch,
    locationMovements, setLocationMovements, ledgerMonthly, setLedgerMonthly,
    ledgerPeriod, setLedgerPeriod, posDaybook, setPosDaybook,
    saved, setSaved, inventoryReady, setInventoryReady,
    daybookReady, setDaybookReady, stockItemsReady, setStockItemsReady,
    salesDetailReady, setSalesDetailReady, singleCaptureReady, setSingleCaptureReady
  };
}

type ScopeFields = ReturnType<typeof useScopeFields>;
function useSavedSelections(fields: ScopeFields) {
  const {
    setScope, setInventory, setStockItems, setSalesDetail,
    setSingleCapture, setSupplierProfit, setSalesComparison, setSalesSummary,
    setOpeningStock, setTransferHistory, setStockInSales, setItemMarket,
    setStockQueryPage, setOffloadSearch, setLocationMovements, setLedgerMonthly,
    setLedgerPeriod, setPosDaybook, setInventoryReady, setDaybookReady,
    setStockItemsReady, setSalesDetailReady, setSingleCaptureReady
  } = fields;

  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (existing) {
      setScope(existing.daybook);
      setInventory({
        enabled: existing.inventory.enabled,
        locationId: existing.inventory.locationId === null ? "" : String(existing.inventory.locationId),
        pageSize: existing.inventory.pageSize,
      });
      setStockItems(existing.stockItems);
      setSalesDetail({ ...existing.salesDetail, locationIds: existing.salesDetail.locationIds.join(","), stockGroupIds: existing.salesDetail.stockGroupIds.join(",") });
      setSingleCapture({ ...existing.singleCapture, priceListLocationId: existing.singleCapture.priceListLocationId === null ? "" : String(existing.singleCapture.priceListLocationId), netPositionToDate: existing.singleCapture.netPositionToDate ?? "", netProfitStartDate: existing.singleCapture.netProfitStartDate ?? "", netProfitEndDate: existing.singleCapture.netProfitEndDate ?? "" });
      if (existing.singleCapture.supplierProfit) setSupplierProfit({ enabled: true, supplierId: String(existing.singleCapture.supplierProfit.supplierId), groupId: existing.singleCapture.supplierProfit.groupId ? String(existing.singleCapture.supplierProfit.groupId) : "", startDate: existing.singleCapture.supplierProfit.startDate, endDate: existing.singleCapture.supplierProfit.endDate, grouping: existing.singleCapture.supplierProfit.grouping });
      if (existing.singleCapture.salesComparison) setSalesComparison({ enabled: true, companyCodes: existing.singleCapture.salesComparison.companyCodes.join(","), startDate: existing.singleCapture.salesComparison.startDate, endDate: existing.singleCapture.salesComparison.endDate });
      if (existing.singleCapture.salesSummary) setSalesSummary({ enabled: true, ...existing.singleCapture.salesSummary, locationIds: existing.singleCapture.salesSummary.locationIds.join(","), stockGroupIds: existing.singleCapture.salesSummary.stockGroupIds.join(",") });
      if (existing.singleCapture.openingStockLocationIds !== null) setOpeningStock({ enabled: true, locationIds: existing.singleCapture.openingStockLocationIds.join(",") });
      if (existing.singleCapture.transferHistory) setTransferHistory({ enabled: true, ...existing.singleCapture.transferHistory });
      if (existing.singleCapture.stockInSales) setStockInSales({ enabled: true, ...existing.singleCapture.stockInSales, locationIds: existing.singleCapture.stockInSales.locationIds.join(","), stockGroupIds: existing.singleCapture.stockInSales.stockGroupIds.join(",") });
      if (existing.singleCapture.itemMarket) setItemMarket({ enabled: true, ...existing.singleCapture.itemMarket, stockGroupNames: existing.singleCapture.itemMarket.stockGroupNames.join(",") });
      if (existing.singleCapture.stockQueryPage) setStockQueryPage({ enabled: true, page: String(existing.singleCapture.stockQueryPage.page), search: existing.singleCapture.stockQueryPage.search });
      if (existing.singleCapture.offloadSearch) setOffloadSearch({ enabled: true, query: existing.singleCapture.offloadSearch });
      if (existing.singleCapture.locationStockMovements) setLocationMovements({ enabled: true, locationId: String(existing.singleCapture.locationStockMovements.locationId), stockItemId: String(existing.singleCapture.locationStockMovements.stockItemId), year: String(existing.singleCapture.locationStockMovements.year), month: String(existing.singleCapture.locationStockMovements.month) });
      if (existing.singleCapture.ledgerMonthly) setLedgerMonthly({ enabled: true, accountId: String(existing.singleCapture.ledgerMonthly.accountId), year: String(existing.singleCapture.ledgerMonthly.year) });
      if (existing.singleCapture.ledgerPeriod) setLedgerPeriod({ enabled: true, accountId: String(existing.singleCapture.ledgerPeriod.accountId), year: String(existing.singleCapture.ledgerPeriod.year), month: String(existing.singleCapture.ledgerPeriod.month) });
      if (existing.singleCapture.posDaybook) setPosDaybook({ enabled: true, locationId: String(existing.singleCapture.posDaybook.locationId), date: existing.singleCapture.posDaybook.date });
    }
    if (actor) void readPreparedInventorySelection(actor).then((value) => setInventoryReady(value ? `${value.pages} pages ready` : null));
    if (actor) void readPreparedDaybookSelection(actor).then((value) => setDaybookReady(value ? `${value.pages} pages ready` : null));
    if (actor) void readPreparedStockItemSelection(actor).then((value) => setStockItemsReady(value ? `${value.pages} pages ready` : null));
    if (actor) void readPreparedSalesDetailSelection(actor).then((value) => setSalesDetailReady(value ? `${value.pages} page pairs ready` : null));
    if (actor) void readPreparedSingleCaptures(actor).then(setSingleCaptureReady);
  }, [
    setScope, setInventory, setStockItems, setSalesDetail,
    setSingleCapture, setSupplierProfit, setSalesComparison, setSalesSummary,
    setOpeningStock, setTransferHistory, setStockInSales, setItemMarket,
    setStockQueryPage, setOffloadSearch, setLocationMovements, setLedgerMonthly,
    setLedgerPeriod, setPosDaybook, setInventoryReady, setDaybookReady,
    setStockItemsReady, setSalesDetailReady, setSingleCaptureReady
  ]);

}
function createScopeSaver(fields: ScopeFields) {
  const {
    scope, inventory, stockItems, salesDetail,
    singleCapture, supplierProfit, salesComparison, salesSummary,
    openingStock, transferHistory, stockInSales, itemMarket,
    stockQueryPage, offloadSearch, locationMovements, ledgerMonthly,
    ledgerPeriod, posDaybook, setSaved
  } = fields;
  const persist = () => {
    const actor = getVerifiedOfflineReadScope();
    if (!actor) return setSaved(false);
    try {
      const parseIds = (input: string) => {
        if (!input.trim()) return [];
        const ids = input.split(",").map((value) => Number(value.trim()));
        if (ids.some((value) => !Number.isSafeInteger(value) || value <= 0) || new Set(ids).size !== ids.length)
          throw new Error("OFFLINE_PREPARATION_IDS_INVALID");
        return ids;
      };
      saveOfflinePreparationSelections(actor, scope, {
        enabled: inventory.enabled,
        locationId: inventory.locationId ? Number(inventory.locationId) : null,
        pageSize: inventory.pageSize,
      }, stockItems, {
        ...salesDetail,
        locationIds: parseIds(salesDetail.locationIds),
        stockGroupIds: parseIds(salesDetail.stockGroupIds),
      }, { ...singleCapture, priceListLocationId: singleCapture.priceListLocationId ? Number(singleCapture.priceListLocationId) : null, netPositionToDate: singleCapture.netPositionToDate || null, netProfitStartDate: singleCapture.netProfitStartDate || null, netProfitEndDate: singleCapture.netProfitEndDate || null,
        supplierProfit: supplierProfit.enabled ? { supplierId: Number(supplierProfit.supplierId), groupId: supplierProfit.groupId ? Number(supplierProfit.groupId) : null, startDate: supplierProfit.startDate, endDate: supplierProfit.endDate, grouping: supplierProfit.grouping } : null,
        salesComparison: salesComparison.enabled ? { companyCodes: salesComparison.companyCodes.split(",").map((code) => code.trim()).filter(Boolean), startDate: salesComparison.startDate, endDate: salesComparison.endDate } : null,
        salesSummary: salesSummary.enabled ? { startDate: salesSummary.startDate, endDate: salesSummary.endDate, grouping: salesSummary.grouping, mergeView: salesSummary.mergeView, profitFilter: salesSummary.profitFilter, search: salesSummary.search, locationIds: parseIds(salesSummary.locationIds), stockGroupIds: parseIds(salesSummary.stockGroupIds) } : null,
        openingStockLocationIds: openingStock.enabled ? parseIds(openingStock.locationIds) : null,
        transferHistory: transferHistory.enabled ? { startDate: transferHistory.startDate, endDate: transferHistory.endDate } : null,
        stockInSales: stockInSales.enabled ? { startDate: stockInSales.startDate, endDate: stockInSales.endDate, grouping: stockInSales.grouping, locationIds: parseIds(stockInSales.locationIds), stockGroupIds: parseIds(stockInSales.stockGroupIds), search: stockInSales.search } : null,
        itemMarket: itemMarket.enabled ? { startDate: itemMarket.startDate, endDate: itemMarket.endDate, stockGroupNames: itemMarket.stockGroupNames.split(",").map((name) => name.trim()).filter(Boolean), search: itemMarket.search } : null,
        stockQueryPage: stockQueryPage.enabled ? { page: Number(stockQueryPage.page), pageSize: 100 as const, search: stockQueryPage.search } : null,
        offloadSearch: offloadSearch.enabled ? offloadSearch.query.trim() : null,
        locationStockMovements: locationMovements.enabled ? { locationId: Number(locationMovements.locationId), stockItemId: Number(locationMovements.stockItemId), year: Number(locationMovements.year), month: Number(locationMovements.month) } : null,
        ledgerMonthly: ledgerMonthly.enabled ? { accountId: Number(ledgerMonthly.accountId), year: Number(ledgerMonthly.year) } : null,
        ledgerPeriod: ledgerPeriod.enabled ? { accountId: Number(ledgerPeriod.accountId), year: Number(ledgerPeriod.year), month: Number(ledgerPeriod.month) } : null,
        posDaybook: posDaybook.enabled ? { locationId: Number(posDaybook.locationId), date: posDaybook.date } : null });
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };

  return persist;
}
export function usePreparationScope() {
  const fields = useScopeFields();
  useSavedSelections(fields);
  return { ...fields, persist: createScopeSaver(fields) };
}
