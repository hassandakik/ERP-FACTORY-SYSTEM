import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { offlineError } from "@/lib/offline/offlineError";

const initial = (): DaybookPreparationSelection => ({
  enabled: false,
  startDate: getAppDate(),
  endDate: getAppDate(),
  sort: "desc",
  hideHistoricalOtw: true,
  pageSize: 100,
});

export function OfflinePreparationScopeSelector({ disabled }: { disabled: boolean }) {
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
  }, []);

  const persist = () => {
    const actor = getVerifiedOfflineReadScope();
    if (!actor) return setSaved(false);
    try {
      const parseIds = (input: string) => {
        if (!input.trim()) return [];
        const ids = input.split(",").map((value) => Number(value.trim()));
        if (ids.some((value) => !Number.isSafeInteger(value) || value <= 0) || new Set(ids).size !== ids.length)
          throw offlineError("OFFLINE_PREPARATION_IDS_INVALID");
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

  return (
    <section className="rounded-md border p-3 space-y-3" aria-label="Choose offline data scope">
      <div>
        <h4 className="text-sm font-semibold">Choose bounded data to prepare</h4>
        <p className="text-xs text-muted-foreground">
          Exact dates and filters stay separate. This records a requested scope only; it stays pending until every page
          can be downloaded under one authoritative dataset revision.
        </p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={scope.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setScope((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save Daybook for an exact date range
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={inventory.enabled}
          disabled={disabled}
          onChange={(event) => setInventory((value) => ({ ...value, enabled: event.target.checked }))}
        />
        Save complete Inventory pages
      </label>
      {inventory.enabled && (
        <label className="text-xs font-medium block max-w-xs">
          Location ID (blank means all permitted locations)
          <Input
            inputMode="numeric"
            value={inventory.locationId}
            disabled={disabled}
            onChange={(event) => setInventory((value) => ({ ...value, locationId: event.target.value }))}
          />
        </label>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockItems.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockItems((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        Save complete Stock Items pages
      </label>
      {stockItems.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Search (blank means all items)
            <Input
              value={stockItems.search}
              maxLength={100}
              disabled={disabled}
              onChange={(event) => setStockItems((value) => ({ ...value, search: event.target.value }))}
            />
          </label>
          <label className="text-xs font-medium">
            Status
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              value={stockItems.active}
              disabled={disabled}
              onChange={(event) => setStockItems((value) => ({ ...value, active: event.target.value as typeof value.active }))}
            >
              <option value="all">Active and inactive</option>
              <option value="true">Active only</option>
              <option value="false">Inactive only</option>
            </select>
          </label>
        </div>
      )}
      {stockItems.enabled && <p className="text-xs text-muted-foreground">{stockItemsReady ?? "Stock Items scope not prepared yet."}</p>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={salesDetail.enabled} disabled={disabled}
          onChange={(event) => { setSaved(false); setSalesDetail((value) => ({ ...value, enabled: event.target.checked })); }} />
        Save complete Sales Detail pages
      </label>
      {salesDetail.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">Start date<Input type="date" value={salesDetail.startDate} disabled={disabled} onChange={(event) => setSalesDetail((value) => ({ ...value, startDate: event.target.value }))} /></label>
          <label className="text-xs font-medium">End date<Input type="date" value={salesDetail.endDate} disabled={disabled} onChange={(event) => setSalesDetail((value) => ({ ...value, endDate: event.target.value }))} /></label>
          <label className="text-xs font-medium">Location IDs (comma-separated; blank means all permitted)<Input value={salesDetail.locationIds} disabled={disabled} onChange={(event) => setSalesDetail((value) => ({ ...value, locationIds: event.target.value }))} /></label>
          <label className="text-xs font-medium">Stock group IDs (comma-separated)<Input value={salesDetail.stockGroupIds} disabled={disabled} onChange={(event) => setSalesDetail((value) => ({ ...value, stockGroupIds: event.target.value }))} /></label>
          <label className="text-xs font-medium">Search<Input value={salesDetail.search} maxLength={100} disabled={disabled} onChange={(event) => setSalesDetail((value) => ({ ...value, search: event.target.value }))} /></label>
        </div>
      )}
      {salesDetail.enabled && <p className="text-xs text-muted-foreground">{salesDetailReady ?? "Sales Detail scope not prepared yet."}</p>}
      <fieldset className="space-y-2 rounded border p-2">
        <legend className="px-1 text-xs font-medium">Complete authorized directories</legend>
        {([[
          "containers", "Containers"
        ], ["accounts", "Accounts"], ["parties", "Parties"], ["posCustomers", "POS Customers"]] as const).map(([key, label]) => (
          <label className="flex items-center gap-2 text-sm" key={key}>
            <input type="checkbox" checked={singleCapture[key]} disabled={disabled}
              onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, [key]: event.target.checked })); }} />
            Save {label}
            {singleCaptureReady.includes(key) ? <span className="text-xs text-muted-foreground">ready</span> : null}
          </label>
        ))}
        <label className="block text-xs font-medium max-w-xs">
          Price List location ID (blank means do not prepare)
          <Input inputMode="numeric" value={singleCapture.priceListLocationId} disabled={disabled}
            onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, priceListLocationId: event.target.value })); }} />
        </label>
        {singleCaptureReady.includes("priceList") ? <p className="text-xs text-muted-foreground">Price List ready</p> : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={singleCapture.combinedInventory} disabled={disabled}
            onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, combinedInventory: event.target.checked })); }} />
          Save complete Combined Inventory
          {singleCaptureReady.includes("combinedInventory") ? <span className="text-xs text-muted-foreground">ready</span> : null}
        </label>
        <label className="block text-xs font-medium max-w-xs">
          Net Position as-of date (blank means do not prepare)
          <Input type="date" value={singleCapture.netPositionToDate} disabled={disabled}
            onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, netPositionToDate: event.target.value })); }} />
        </label>
        {singleCaptureReady.includes("netPosition") ? <p className="text-xs text-muted-foreground">Net Position ready</p> : null}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-xs font-medium">
            Net Profit start date (leave both blank to skip)
            <Input type="date" value={singleCapture.netProfitStartDate} disabled={disabled}
              onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, netProfitStartDate: event.target.value })); }} />
          </label>
          <label className="block text-xs font-medium">
            Net Profit end date
            <Input type="date" value={singleCapture.netProfitEndDate} disabled={disabled}
              onChange={(event) => { setSaved(false); setSingleCapture((value) => ({ ...value, netProfitEndDate: event.target.value })); }} />
          </label>
        </div>
        {singleCaptureReady.includes("netProfit") ? <p className="text-xs text-muted-foreground">Net Profit and Analytics statement ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={supplierProfit.enabled} disabled={disabled} onChange={(event) => setSupplierProfit((value) => ({ ...value, enabled: event.target.checked }))} />Save exact Supplier Profit</label>
        {supplierProfit.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Supplier ID<Input inputMode="numeric" value={supplierProfit.supplierId} onChange={(event) => setSupplierProfit((value) => ({ ...value, supplierId: event.target.value }))} /></label>
          <label className="text-xs">Group ID (optional)<Input inputMode="numeric" value={supplierProfit.groupId} onChange={(event) => setSupplierProfit((value) => ({ ...value, groupId: event.target.value }))} /></label>
          <label className="text-xs">Grouping<select className="block h-10 w-full rounded-md border bg-background px-3" value={supplierProfit.grouping} onChange={(event) => setSupplierProfit((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }))}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
          <label className="text-xs">Supplier Profit start date<Input type="date" value={supplierProfit.startDate} onChange={(event) => setSupplierProfit((value) => ({ ...value, startDate: event.target.value }))} /></label>
          <label className="text-xs">Supplier Profit end date<Input type="date" value={supplierProfit.endDate} onChange={(event) => setSupplierProfit((value) => ({ ...value, endDate: event.target.value }))} /></label>
        </div>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={salesComparison.enabled} disabled={disabled} onChange={(event) => setSalesComparison((value) => ({ ...value, enabled: event.target.checked }))} />Save exact Sales Comparison</label>
        {salesComparison.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Company codes (comma-separated)<Input value={salesComparison.companyCodes} onChange={(event) => setSalesComparison((value) => ({ ...value, companyCodes: event.target.value }))} /></label>
          <label className="text-xs">Comparison start date<Input type="date" value={salesComparison.startDate} onChange={(event) => setSalesComparison((value) => ({ ...value, startDate: event.target.value }))} /></label>
          <label className="text-xs">Comparison end date<Input type="date" value={salesComparison.endDate} onChange={(event) => setSalesComparison((value) => ({ ...value, endDate: event.target.value }))} /></label>
        </div>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={salesSummary.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Sales Summary</label>
        {salesSummary.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Sales Summary start date<Input type="date" value={salesSummary.startDate} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, startDate: event.target.value })); }} /></label>
          <label className="text-xs">Sales Summary end date<Input type="date" value={salesSummary.endDate} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, endDate: event.target.value })); }} /></label>
          <label className="text-xs">Sales Summary grouping<select className="block h-10 w-full rounded-md border bg-background px-3" value={salesSummary.grouping} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, grouping: event.target.value as typeof value.grouping })); }}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
          <label className="text-xs">Sales Summary profit filter<select className="block h-10 w-full rounded-md border bg-background px-3" value={salesSummary.profitFilter} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, profitFilter: event.target.value as typeof value.profitFilter })); }}><option value="all">All</option><option value="positive">Positive profit</option><option value="negative">Negative profit</option></select></label>
          <label className="text-xs">Sales Summary search<Input value={salesSummary.search} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, search: event.target.value })); }} /></label>
          <label className="text-xs">Sales Summary location IDs<Input value={salesSummary.locationIds} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, locationIds: event.target.value })); }} /></label>
          <label className="text-xs">Sales Summary stock group IDs<Input value={salesSummary.stockGroupIds} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, stockGroupIds: event.target.value })); }} /></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={salesSummary.mergeView} disabled={disabled} onChange={(event) => { setSaved(false); setSalesSummary((value) => ({ ...value, mergeView: event.target.checked })); }} />Merge cash and credit sales</label>
        </div>}
        {singleCaptureReady.includes("salesSummary") ? <p className="text-xs text-muted-foreground">Sales Summary ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={openingStock.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setOpeningStock((value) => ({ ...value, enabled: event.target.checked })); }} />Save Opening Stock summary and grouped detail</label>
        {openingStock.enabled ? <label className="block max-w-xs text-xs font-medium">Opening Stock location IDs<Input value={openingStock.locationIds} disabled={disabled} placeholder="Blank means all permitted locations" onChange={(event) => { setSaved(false); setOpeningStock((value) => ({ ...value, locationIds: event.target.value })); }} /></label> : null}
        {singleCaptureReady.includes("openingStock") ? <p className="text-xs text-muted-foreground">Opening Stock ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={transferHistory.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setTransferHistory((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Stock Transfer History</label>
        {transferHistory.enabled ? <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Transfer History start date<Input type="date" value={transferHistory.startDate} disabled={disabled} onChange={(event) => { setSaved(false); setTransferHistory((value) => ({ ...value, startDate: event.target.value })); }} /></label>
          <label className="text-xs">Transfer History end date<Input type="date" value={transferHistory.endDate} disabled={disabled} onChange={(event) => { setSaved(false); setTransferHistory((value) => ({ ...value, endDate: event.target.value })); }} /></label>
        </div> : null}
        {singleCaptureReady.includes("transferHistory") ? <p className="text-xs text-muted-foreground">Stock Transfer History ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stockInSales.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Stock &amp; Sales summary</label>
        {stockInSales.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Stock &amp; Sales start date<Input type="date" value={stockInSales.startDate} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, startDate: event.target.value })); }} /></label>
          <label className="text-xs">Stock &amp; Sales end date<Input type="date" value={stockInSales.endDate} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, endDate: event.target.value })); }} /></label>
          <label className="text-xs">Stock &amp; Sales grouping<select className="block h-10 w-full rounded-md border bg-background px-3" value={stockInSales.grouping} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, grouping: event.target.value as typeof value.grouping })); }}><option value="daily">Daily</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
          <label className="text-xs">Stock &amp; Sales location IDs<Input value={stockInSales.locationIds} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, locationIds: event.target.value })); }} /></label>
          <label className="text-xs">Stock &amp; Sales stock group IDs<Input value={stockInSales.stockGroupIds} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, stockGroupIds: event.target.value })); }} /></label>
          <label className="text-xs">Stock &amp; Sales search<Input value={stockInSales.search} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setStockInSales((value) => ({ ...value, search: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("stockInSales") ? <p className="text-xs text-muted-foreground">Stock &amp; Sales ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={itemMarket.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setItemMarket((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact active-company Item Market</label>
        {itemMarket.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Item Market start date<Input type="date" value={itemMarket.startDate} disabled={disabled} onChange={(event) => { setSaved(false); setItemMarket((value) => ({ ...value, startDate: event.target.value })); }} /></label>
          <label className="text-xs">Item Market end date<Input type="date" value={itemMarket.endDate} disabled={disabled} onChange={(event) => { setSaved(false); setItemMarket((value) => ({ ...value, endDate: event.target.value })); }} /></label>
          <label className="text-xs">Item Market stock group names<Input value={itemMarket.stockGroupNames} disabled={disabled} onChange={(event) => { setSaved(false); setItemMarket((value) => ({ ...value, stockGroupNames: event.target.value })); }} /></label>
          <label className="text-xs">Item Market search<Input value={itemMarket.search} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setItemMarket((value) => ({ ...value, search: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("itemMarket") ? <p className="text-xs text-muted-foreground">Item Market ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stockQueryPage.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Stock Query page</label>
        {stockQueryPage.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Stock Query page<Input inputMode="numeric" value={stockQueryPage.page} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, page: event.target.value })); }} /></label>
          <label className="text-xs">Stock Query search<Input value={stockQueryPage.search} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setStockQueryPage((value) => ({ ...value, search: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("stockQueryPage") ? <p className="text-xs text-muted-foreground">Exact Stock Query page ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={offloadSearch.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setOffloadSearch((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Offload Search</label>
        {offloadSearch.enabled ? <label className="block max-w-xs text-xs">Offload search<Input value={offloadSearch.query} minLength={2} maxLength={100} disabled={disabled} onChange={(event) => { setSaved(false); setOffloadSearch((value) => ({ ...value, query: event.target.value })); }} /></label> : null}
        {singleCaptureReady.includes("offloadSearch") ? <p className="text-xs text-muted-foreground">Exact Offload Search ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={locationMovements.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Location Stock Movements month</label>
        {locationMovements.enabled && <div className="grid gap-2 sm:grid-cols-4">
          <label className="text-xs">Movement location ID<Input inputMode="numeric" value={locationMovements.locationId} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, locationId: event.target.value })); }} /></label>
          <label className="text-xs">Movement stock item ID<Input inputMode="numeric" value={locationMovements.stockItemId} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, stockItemId: event.target.value })); }} /></label>
          <label className="text-xs">Movement year<Input inputMode="numeric" value={locationMovements.year} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, year: event.target.value })); }} /></label>
          <label className="text-xs">Movement month<Input inputMode="numeric" value={locationMovements.month} disabled={disabled} onChange={(event) => { setSaved(false); setLocationMovements((value) => ({ ...value, month: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("locationStockMovements") ? <p className="text-xs text-muted-foreground">Location Stock Movements ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ledgerMonthly.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Account Monthly Summary</label>
        {ledgerMonthly.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Monthly summary account ID<Input inputMode="numeric" value={ledgerMonthly.accountId} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, accountId: event.target.value })); }} /></label>
          <label className="text-xs">Calendar year<Input inputMode="numeric" value={ledgerMonthly.year} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerMonthly((value) => ({ ...value, year: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("ledgerMonthly") ? <p className="text-xs text-muted-foreground">Account Monthly Summary ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ledgerPeriod.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact Account Period Summary</label>
        {ledgerPeriod.enabled && <div className="grid gap-2 sm:grid-cols-3">
          <label className="text-xs">Period summary account ID<Input inputMode="numeric" value={ledgerPeriod.accountId} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, accountId: event.target.value })); }} /></label>
          <label className="text-xs">Year<Input inputMode="numeric" value={ledgerPeriod.year} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, year: event.target.value })); }} /></label>
          <label className="text-xs">Month<Input inputMode="numeric" value={ledgerPeriod.month} disabled={disabled} onChange={(event) => { setSaved(false); setLedgerPeriod((value) => ({ ...value, month: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("ledgerPeriod") ? <p className="text-xs text-muted-foreground">Account Period Summary ready</p> : null}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={posDaybook.enabled} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, enabled: event.target.checked })); }} />Save exact POS Daybook day</label>
        {posDaybook.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Permitted POS location ID<Input inputMode="numeric" value={posDaybook.locationId} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, locationId: event.target.value })); }} /></label>
          <label className="text-xs">POS Daybook date<Input type="date" value={posDaybook.date} disabled={disabled} onChange={(event) => { setSaved(false); setPosDaybook((value) => ({ ...value, date: event.target.value })); }} /></label>
        </div>}
        {singleCaptureReady.includes("posDaybook") ? <p className="text-xs text-muted-foreground">POS Daybook ready</p> : null}
      </fieldset>
      {inventory.enabled && (
        <p className="text-xs text-muted-foreground">{inventoryReady ?? "Inventory scope not prepared yet."}</p>
      )}
      {scope.enabled && (
        <p className="text-xs text-muted-foreground">{daybookReady ?? "Daybook scope not prepared yet."}</p>
      )}
      {scope.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs font-medium">
            Start date
            <Input
              type="date"
              value={scope.startDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setScope((value) => ({ ...value, startDate: event.target.value }));
              }}
            />
          </label>
          <label className="text-xs font-medium">
            End date
            <Input
              type="date"
              value={scope.endDate}
              disabled={disabled}
              onChange={(event) => {
                setSaved(false);
                setScope((value) => ({ ...value, endDate: event.target.value }));
              }}
            />
          </label>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={persist}>
          Save preparation scope
        </Button>
        <span className="text-xs text-muted-foreground">
          {saved ? "Exact preparation scope saved." : ""}
        </span>
      </div>
    </section>
  );
}
