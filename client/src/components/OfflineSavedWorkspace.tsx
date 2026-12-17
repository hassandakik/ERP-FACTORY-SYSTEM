import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineSavedRecords } from "./OfflineSavedRecords";
import { Link, useLocation, useSearch } from "wouter";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { OfflineAccountsDirectory, OfflinePartiesDirectory } from "@/pages/accounts/OfflineBusinessDirectories";
import { OfflineClosingStockSummary } from "@/pages/OfflineClosingStockSummary";
import { OfflineClosingStockDetail, parseOfflineClosingStockDetailRoute } from "@/pages/OfflineClosingStockDetail";
import { OfflineLocationStockSummary } from "@/pages/OfflineLocationStockSummary";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineNetProfitStatement } from "@/pages/OfflineNetProfitStatement";
import { OfflineSupplierProfit } from "@/pages/OfflineSupplierProfit";
import { OfflineSalesComparison } from "@/pages/OfflineSalesComparison";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import { OfflineVoucherList } from "@/pages/OfflineVoucherList";
import { OfflineLedgerMonthlySummary, parseOfflineLedgerMonthlyRoute } from "@/pages/OfflineLedgerMonthlySummary";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { isOfflineStockItemsRoute } from "@/pages/stockitems/savedStockItems";
import { OfflineStockQuery } from "@/pages/stock-query/OfflineStockQuery";
import { OfflineSalesSummary } from "@/pages/OfflineSalesSummary";
import { OfflineLedgerPeriodSummary, parseOfflineLedgerPeriodRoute } from "@/pages/OfflineLedgerPeriodSummary";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";
import { OfflinePosPriceList } from "@/pages/OfflinePosPriceList";
import { OfflineStockInSalesSummary } from "@/pages/OfflineStockInSalesSummary";
import { OfflineSalesDetail } from "@/pages/OfflineSalesDetail";
import { OfflineCombinedInventory } from "@/pages/OfflineCombinedInventory";
import { OfflineItemMarketAnalysis } from "@/pages/OfflineItemMarketAnalysis";
import {
  OfflineOpeningStockDetail,
  OfflineOpeningStockSummary,
  parseOfflineOpeningStockDetailRoute,
} from "@/pages/OfflineOpeningStock";
import { isOfflineStockQueryRoute } from "@/pages/stock-query/savedStockQuery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
export function OfflineSavedWorkspace() {
  const {
    generation,
    automaticAttempts,
    selected,
    setSelected,
    workspace,
    setWorkspace,
    passphrase,
    setPassphrase,
    tickets,
    index,
    setIndex,
    search,
    setSearch,
    busy,
    error,
    now,
    unlock,
  } = useOfflineWorkspaceSession();
  const [path] = useLocation();
  const queryString = useSearch();
  const stockQuery = isOfflineStockQueryRoute(path, queryString);
  const stockItems = isOfflineStockItemsRoute(path, queryString);
  const offloadSearch =
    path === "/offload-item-search" || (path === "/stock" && new URLSearchParams(queryString).get("tab") === "offload");
  const daybook = path === "/daybook" && !queryString;
  const containers = isOfflineContainersRoute(path, queryString);
  const locationDirectory = isOfflineLocationDirectoryRoute(path, queryString);
  const accountsUnavailable = path === "/accounts";
  const partiesUnavailable = path === "/parties";
  const vouchersUnavailable = path === "/vouchers";
  const closingStock = path === "/closing-stock-summary";
  const closingStockDetail = parseOfflineClosingStockDetailRoute(path, queryString);
  const locationSummary = path === "/location-summary";
  const combinedInventory =
    path === "/inventory" &&
    new URLSearchParams(queryString).get("tab") === "on-the-way" &&
    new URLSearchParams(queryString).get("view") === "combined";
  const netPosition = path === "/net-position-details";
  const netProfit = path === "/net-profit-report" || path === "/analytics";
  const supplierProfit = path === "/supplier-profit-reconciliation";
  const locationMovements = parseOfflineLocationStockMovementRoute(path, queryString);
  const ledgerMonthly = parseOfflineLedgerMonthlyRoute(path, queryString);
  const salesSummary = path === "/sales-report" && !queryString;
  const salesDetail = path === "/sales-report/detail";
  const ledgerPeriod = parseOfflineLedgerPeriodRoute(path, queryString);
  const posCustomers = path === "/pos-customers" && !queryString;
  const posDaybook = path === "/pos-daybook";
  const posPriceList = (path === "/pos-price-list" || path === "/price-list") && !queryString;
  const stockInSalesParams = new URLSearchParams(queryString);
  const stockInSales =
    path === "/stock-in-sales-report" &&
    [...stockInSalesParams.keys()].every((key) =>
      ["startDate", "endDate", "grouping", "locationIds", "stockGroupIds", "search"].includes(key)
    );
  const itemMarket = path === "/item-market-analysis";
  const transferHistory = path === "/sales-tools" && new URLSearchParams(queryString).get("tab") === "transfers";
  const posDaybookDate = posDaybook ? new URLSearchParams(queryString).get("date") : null;
  const openingStock = path === "/opening-stock" && !queryString;
  const openingStockDetail = parseOfflineOpeningStockDetailRoute(path, queryString);
  const salesComparison = path === "/sales-report/comparison";
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-muted text-foreground">
        Offline saved workspace — read only. No transactions can be posted here.
      </div>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reconnect / reload
      </Button>
      {!workspace ? (
        <form
          className="space-y-3 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock();
          }}
        >
          <h1 className="text-xl font-semibold">Open a prepared company</h1>
          <select
            className="w-full border rounded p-2 bg-background"
            value={selected}
            disabled={busy}
            onChange={(e) => setSelected(e.target.value)}
          >
            {tickets.map((ticket) => (
              <option key={ticket.key} value={ticket.key}>
                Company {ticket.companyId} · {formatDateTime(ticket.verifiedAt)}
              </option>
            ))}
          </select>
          <Input
            type="password"
            autoComplete="off"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Offline passphrase"
          />
          <Button disabled={busy || !selected || !passphrase} type="submit">
            {busy ? "Unlocking…" : "Open saved data"}
          </Button>
          {error && <p role="alert">{error}</p>}
        </form>
      ) : (
        <>
          <h1 className="text-xl font-semibold">{workspace.name}</h1>
          <p>Available until {formatDateTime(workspace.expiresAt)}</p>
          <Button
            variant="outline"
            onClick={() => {
              generation.current++;
              setWorkspace(null);
              setSearch("");
            }}
          >
            Lock / switch company
          </Button>
          {tickets
            .filter((ticket) => ticket.key !== workspace.ticket.key)
            .map((ticket) => (
              <Button
                key={ticket.key}
                variant="outline"
                onClick={() => {
                  generation.current++;
                  automaticAttempts.current.delete(ticket.key);
                  setSelected(ticket.key);
                  setWorkspace(null);
                  setSearch("");
                }}
              >
                Switch to Company {ticket.companyId}
              </Button>
            ))}
          {(stockQuery ||
            stockItems ||
            offloadSearch ||
            daybook ||
            containers ||
            locationDirectory ||
            accountsUnavailable ||
            partiesUnavailable ||
            vouchersUnavailable ||
            closingStock ||
            closingStockDetail ||
            locationSummary ||
            combinedInventory ||
            netPosition ||
            locationMovements ||
            ledgerMonthly ||
            salesSummary ||
            ledgerPeriod ||
            posCustomers ||
            posDaybook ||
            posPriceList ||
            stockInSales ||
            itemMarket ||
            transferHistory ||
            openingStock ||
            openingStockDetail ||
            salesComparison) && (
            <nav aria-label="Offline ERP pages" className="flex gap-4 text-sm">
              <Link href="/stock?tab=query" aria-current={stockQuery ? "page" : undefined}>
                Stock Query
              </Link>
              <Link href="/stock?tab=items" aria-current={stockItems ? "page" : undefined}>
                Stock Items
              </Link>
              <Link href="/stock?tab=offload" aria-current={offloadSearch ? "page" : undefined}>
                Offload Search
              </Link>
              <Link href="/daybook" aria-current={daybook ? "page" : undefined}>
                Daybook
              </Link>
              <Link href="/containers" aria-current={containers ? "page" : undefined}>
                Containers
              </Link>
              <Link href="/inventory?tab=by-location" aria-current={locationDirectory ? "page" : undefined}>
                Inventory by Location
              </Link>
              <Link
                href="/inventory?tab=on-the-way&view=combined"
                aria-current={combinedInventory ? "page" : undefined}
              >
                Combined Inventory
              </Link>
              <Link href="/accounts" aria-current={accountsUnavailable ? "page" : undefined}>
                Accounts
              </Link>
              <Link href="/parties" aria-current={partiesUnavailable ? "page" : undefined}>
                Parties
              </Link>
              <Link href="/pos-customers" aria-current={posCustomers ? "page" : undefined}>
                POS Customers
              </Link>
              <Link href="/pos-daybook" aria-current={posDaybook ? "page" : undefined}>
                POS Daybook
              </Link>
              <Link href="/pos-price-list" aria-current={posPriceList ? "page" : undefined}>
                Price List
              </Link>
              <Link href="/stock-in-sales-report" aria-current={stockInSales ? "page" : undefined}>
                Stock &amp; Sales
              </Link>
              <Link href="/item-market-analysis" aria-current={itemMarket ? "page" : undefined}>
                Item Market
              </Link>
              <Link href="/sales-tools?tab=transfers" aria-current={transferHistory ? "page" : undefined}>
                Transfer History
              </Link>
              <Link href="/vouchers" aria-current={vouchersUnavailable ? "page" : undefined}>
                Vouchers
              </Link>
              <Link href="/analytics" aria-current={netProfit ? "page" : undefined}>
                Reports
              </Link>
              <Link href="/closing-stock-summary" aria-current={closingStock ? "page" : undefined}>
                Closing Stock
              </Link>
              <Link href="/location-summary" aria-current={locationSummary ? "page" : undefined}>
                Location Summary
              </Link>
              <Link href="/net-position-details" aria-current={netPosition ? "page" : undefined}>
                Net Position
              </Link>
              <Link href="/opening-stock" aria-current={openingStock || !!openingStockDetail ? "page" : undefined}>
                Opening Stock
              </Link>
            </nav>
          )}
          {stockQuery ? (
            <OfflineStockQuery
              key={workspace.ticket.key}
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              query={new URLSearchParams(queryString).get("q")?.trim() ?? ""}
            />
          ) : stockItems ? (
            <OfflineStockItems
              key={workspace.ticket.key}
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : offloadSearch ? (
            <OfflineOffloadItemSearch
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : daybook ? (
            <OfflineDaybook
              key={workspace.ticket.key}
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : containers ? (
            <OfflineContainers
              key={workspace.ticket.key}
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : locationDirectory ? (
            <OfflineLocationDirectory
              key={workspace.ticket.key}
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : accountsUnavailable ? (
            <OfflineAccountsDirectory
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : partiesUnavailable ? (
            <OfflinePartiesDirectory
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : vouchersUnavailable ? (
            <OfflineVoucherList reads={workspace.reads} now={Math.max(now, Date.now())} />
          ) : closingStock ? (
            <OfflineClosingStockSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : closingStockDetail ? (
            <OfflineClosingStockDetail
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              groupId={closingStockDetail.groupId}
              requestedName={closingStockDetail.requestedName}
            />
          ) : locationSummary ? (
            <OfflineLocationStockSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : combinedInventory ? (
            <OfflineCombinedInventory
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : netPosition ? (
            <OfflineNetPositionSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : netProfit ? (
            <OfflineNetProfitStatement
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : supplierProfit ? (
            <OfflineSupplierProfit
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : salesComparison ? (
            <OfflineSalesComparison reads={workspace.reads} now={Math.max(now, Date.now())} />
          ) : locationMovements ? (
            <OfflineLocationStockMovements
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              route={locationMovements}
            />
          ) : ledgerMonthly ? (
            <OfflineLedgerMonthlySummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              accountId={ledgerMonthly}
            />
          ) : salesSummary ? (
            <OfflineSalesSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : salesDetail ? (
            <OfflineSalesDetail
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              query={queryString}
            />
          ) : ledgerPeriod ? (
            <OfflineLedgerPeriodSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              route={ledgerPeriod}
            />
          ) : posCustomers ? (
            <OfflinePOSCustomers
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : posDaybook ? (
            <OfflinePOSDaybook
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              requestedDate={posDaybookDate}
            />
          ) : posPriceList ? (
            <OfflinePosPriceList
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : stockInSales ? (
            <OfflineStockInSalesSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : itemMarket ? (
            <OfflineItemMarketAnalysis
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : transferHistory ? (
            <OfflineStockTransferHistory reads={workspace.reads} now={Math.max(now, Date.now())} />
          ) : openingStock ? (
            <OfflineOpeningStockSummary
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
            />
          ) : openingStockDetail ? (
            <OfflineOpeningStockDetail
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              now={Math.max(now, Date.now())}
              route={openingStockDetail}
            />
          ) : (
            <OfflineSavedRecords
              companyId={workspace.ticket.companyId}
              reads={workspace.reads}
              index={index}
              setIndex={setIndex}
              search={search}
              setSearch={setSearch}
              now={now}
            />
          )}
        </>
      )}
    </main>
  );
}
