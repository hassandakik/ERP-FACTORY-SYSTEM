import {
  parseIds,
  initialSupplierProfit,
  initialSalesComparison,
  initialSalesSummary,
  serializeSalesPreparation,
  initialOpeningStock,
  initialTransferHistory,
  initialStockInSales,
  initialItemMarket,
  serializeInventoryReportPreparation,
  initialStockQueryPage,
  initialOffloadSearch,
  initialLocationMovements,
  initialLedgerMonthly,
  initialLedgerPeriod,
  initialPosDaybook,
  serializeDetailPreparation,
} from "./offlinePreparationDraftValues";
import { readPreparedInventorySelection } from "@/lib/offline/prepareSelectedInventoryPages";
import { readPreparedDaybookSelection } from "@/lib/offline/prepareSelectedDaybookPages";
import { readPreparedStockItemSelection } from "@/lib/offline/prepareSelectedStockItemPages";
import { readPreparedSalesDetailSelection } from "@/lib/offline/prepareSelectedSalesDetailPages";
import { readPreparedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import { useEffect, useState } from "react";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import {
  loadOfflinePreparationSelections,
  type DaybookPreparationSelection,
} from "@/lib/offline/offlinePreparationSelections";

const initial = (): DaybookPreparationSelection => ({
  enabled: false,
  startDate: getAppDate(),
  endDate: getAppDate(),
  sort: "desc",
  hideHistoricalOtw: true,
  pageSize: 100,
});

export function usePagedPreparationDraft() {
  const [scope, setScope] = useState<DaybookPreparationSelection>(initial);
  const [inventory, setInventory] = useState({ enabled: true, locationId: "", pageSize: 100 as 100 | 250 });
  const [stockItems, setStockItems] = useState({
    enabled: false,
    search: "",
    active: "all" as "all" | "true" | "false",
    pageSize: 100 as 100 | 250,
  });
  const [salesDetail, setSalesDetail] = useState({
    enabled: false,
    startDate: getAppDate(),
    endDate: getAppDate(),
    locationIds: "",
    stockGroupIds: "",
    search: "",
    pageSize: 100 as 25 | 50 | 100,
  });
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (!existing) return;
    setScope(existing.daybook);
    setInventory({
      enabled: existing.inventory.enabled,
      locationId: existing.inventory.locationId === null ? "" : String(existing.inventory.locationId),
      pageSize: existing.inventory.pageSize,
    });
    setStockItems(existing.stockItems);
    setSalesDetail({
      ...existing.salesDetail,
      locationIds: existing.salesDetail.locationIds.join(","),
      stockGroupIds: existing.salesDetail.stockGroupIds.join(","),
    });
  }, []);
  return {
    scope: [scope, setScope] as const,
    inventory: [inventory, setInventory] as const,
    stockItems: [stockItems, setStockItems] as const,
    salesDetail: [salesDetail, setSalesDetail] as const,
    serialize: () => {
      return [
        scope,
        {
          enabled: inventory.enabled,
          locationId: inventory.locationId ? Number(inventory.locationId) : null,
          pageSize: inventory.pageSize,
        },
        stockItems,
        {
          ...salesDetail,
          locationIds: parseIds(salesDetail.locationIds),
          stockGroupIds: parseIds(salesDetail.stockGroupIds),
        },
      ] as const;
    },
  };
}

export function useDirectoryPreparationDraft() {
  const [singleCapture, setSingleCapture] = useState({
    containers: false,
    accounts: false,
    parties: false,
    posCustomers: false,
    priceListLocationId: "",
    combinedInventory: false,
    netPositionToDate: "",
    netProfitStartDate: "",
    netProfitEndDate: "",
  });
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (!existing) return;
    setSingleCapture({
      ...existing.singleCapture,
      priceListLocationId:
        existing.singleCapture.priceListLocationId === null ? "" : String(existing.singleCapture.priceListLocationId),
      netPositionToDate: existing.singleCapture.netPositionToDate ?? "",
      netProfitStartDate: existing.singleCapture.netProfitStartDate ?? "",
      netProfitEndDate: existing.singleCapture.netProfitEndDate ?? "",
    });
  }, []);
  return {
    singleCapture: [singleCapture, setSingleCapture] as const,
    serialize: () => {
      return {
        ...singleCapture,
        priceListLocationId: singleCapture.priceListLocationId ? Number(singleCapture.priceListLocationId) : null,
        netPositionToDate: singleCapture.netPositionToDate || null,
        netProfitStartDate: singleCapture.netProfitStartDate || null,
        netProfitEndDate: singleCapture.netProfitEndDate || null,
      };
    },
  };
}

export function useSalesPreparationDraft() {
  const [supplierProfit, setSupplierProfit] = useState(initialSupplierProfit());
  const [salesComparison, setSalesComparison] = useState(initialSalesComparison());
  const [salesSummary, setSalesSummary] = useState(initialSalesSummary());
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (!existing) return;
    if (existing.singleCapture.supplierProfit)
      setSupplierProfit({
        enabled: true,
        supplierId: String(existing.singleCapture.supplierProfit.supplierId),
        groupId: existing.singleCapture.supplierProfit.groupId
          ? String(existing.singleCapture.supplierProfit.groupId)
          : "",
        startDate: existing.singleCapture.supplierProfit.startDate,
        endDate: existing.singleCapture.supplierProfit.endDate,
        grouping: existing.singleCapture.supplierProfit.grouping,
      });
    if (existing.singleCapture.salesComparison)
      setSalesComparison({
        enabled: true,
        companyCodes: existing.singleCapture.salesComparison.companyCodes.join(","),
        startDate: existing.singleCapture.salesComparison.startDate,
        endDate: existing.singleCapture.salesComparison.endDate,
      });
    if (existing.singleCapture.salesSummary)
      setSalesSummary({
        enabled: true,
        ...existing.singleCapture.salesSummary,
        locationIds: existing.singleCapture.salesSummary.locationIds.join(","),
        stockGroupIds: existing.singleCapture.salesSummary.stockGroupIds.join(","),
      });
  }, []);
  return {
    supplierProfit: [supplierProfit, setSupplierProfit] as const,
    salesComparison: [salesComparison, setSalesComparison] as const,
    salesSummary: [salesSummary, setSalesSummary] as const,
    serialize: () => serializeSalesPreparation({ supplierProfit, salesComparison, salesSummary }),
  };
}

export function useInventoryReportPreparationDraft() {
  const [openingStock, setOpeningStock] = useState(initialOpeningStock());
  const [transferHistory, setTransferHistory] = useState(initialTransferHistory());
  const [stockInSales, setStockInSales] = useState(initialStockInSales());
  const [itemMarket, setItemMarket] = useState(initialItemMarket());
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (!existing) return;
    if (existing.singleCapture.openingStockLocationIds !== null)
      setOpeningStock({ enabled: true, locationIds: existing.singleCapture.openingStockLocationIds.join(",") });
    if (existing.singleCapture.transferHistory)
      setTransferHistory({ enabled: true, ...existing.singleCapture.transferHistory });
    if (existing.singleCapture.stockInSales)
      setStockInSales({
        enabled: true,
        ...existing.singleCapture.stockInSales,
        locationIds: existing.singleCapture.stockInSales.locationIds.join(","),
        stockGroupIds: existing.singleCapture.stockInSales.stockGroupIds.join(","),
      });
    if (existing.singleCapture.itemMarket)
      setItemMarket({
        enabled: true,
        ...existing.singleCapture.itemMarket,
        stockGroupNames: existing.singleCapture.itemMarket.stockGroupNames.join(","),
      });
  }, []);
  return {
    openingStock: [openingStock, setOpeningStock] as const,
    transferHistory: [transferHistory, setTransferHistory] as const,
    stockInSales: [stockInSales, setStockInSales] as const,
    itemMarket: [itemMarket, setItemMarket] as const,
    serialize: () => serializeInventoryReportPreparation({ openingStock, transferHistory, stockInSales, itemMarket }),
  };
}

export function useDetailPreparationDraft() {
  const [stockQueryPage, setStockQueryPage] = useState(initialStockQueryPage());
  const [offloadSearch, setOffloadSearch] = useState(initialOffloadSearch());
  const [locationMovements, setLocationMovements] = useState(initialLocationMovements());
  const [ledgerMonthly, setLedgerMonthly] = useState(initialLedgerMonthly());
  const [ledgerPeriod, setLedgerPeriod] = useState(initialLedgerPeriod());
  const [posDaybook, setPosDaybook] = useState(initialPosDaybook());
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    const existing = actor ? loadOfflinePreparationSelections(actor) : null;
    if (!existing) return;
    if (existing.singleCapture.stockQueryPage)
      setStockQueryPage({
        enabled: true,
        page: String(existing.singleCapture.stockQueryPage.page),
        search: existing.singleCapture.stockQueryPage.search,
      });
    if (existing.singleCapture.offloadSearch)
      setOffloadSearch({ enabled: true, query: existing.singleCapture.offloadSearch });
    if (existing.singleCapture.locationStockMovements)
      setLocationMovements({
        enabled: true,
        locationId: String(existing.singleCapture.locationStockMovements.locationId),
        stockItemId: String(existing.singleCapture.locationStockMovements.stockItemId),
        year: String(existing.singleCapture.locationStockMovements.year),
        month: String(existing.singleCapture.locationStockMovements.month),
      });
    if (existing.singleCapture.ledgerMonthly)
      setLedgerMonthly({
        enabled: true,
        accountId: String(existing.singleCapture.ledgerMonthly.accountId),
        year: String(existing.singleCapture.ledgerMonthly.year),
      });
    if (existing.singleCapture.ledgerPeriod)
      setLedgerPeriod({
        enabled: true,
        accountId: String(existing.singleCapture.ledgerPeriod.accountId),
        year: String(existing.singleCapture.ledgerPeriod.year),
        month: String(existing.singleCapture.ledgerPeriod.month),
      });
    if (existing.singleCapture.posDaybook)
      setPosDaybook({
        enabled: true,
        locationId: String(existing.singleCapture.posDaybook.locationId),
        date: existing.singleCapture.posDaybook.date,
      });
  }, []);
  return {
    stockQueryPage: [stockQueryPage, setStockQueryPage] as const,
    offloadSearch: [offloadSearch, setOffloadSearch] as const,
    locationMovements: [locationMovements, setLocationMovements] as const,
    ledgerMonthly: [ledgerMonthly, setLedgerMonthly] as const,
    ledgerPeriod: [ledgerPeriod, setLedgerPeriod] as const,
    posDaybook: [posDaybook, setPosDaybook] as const,
    serialize: () =>
      serializeDetailPreparation({
        stockQueryPage,
        offloadSearch,
        locationMovements,
        ledgerMonthly,
        ledgerPeriod,
        posDaybook,
      }),
  };
}

export function usePreparationReadiness() {
  const [inventoryReady, setInventoryReady] = useState<string | null>(null);
  const [daybookReady, setDaybookReady] = useState<string | null>(null);
  const [stockItemsReady, setStockItemsReady] = useState<string | null>(null);
  const [salesDetailReady, setSalesDetailReady] = useState<string | null>(null);
  const [singleCaptureReady, setSingleCaptureReady] = useState<string[]>([]);
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    if (actor)
      void readPreparedInventorySelection(actor).then((value) =>
        setInventoryReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedDaybookSelection(actor).then((value) =>
        setDaybookReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedStockItemSelection(actor).then((value) =>
        setStockItemsReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedSalesDetailSelection(actor).then((value) =>
        setSalesDetailReady(value ? `${value.pages} page pairs ready` : null)
      );
    if (actor) void readPreparedSingleCaptures(actor).then(setSingleCaptureReady);
  }, []);
  return { inventoryReady, daybookReady, stockItemsReady, salesDetailReady, singleCaptureReady };
}
