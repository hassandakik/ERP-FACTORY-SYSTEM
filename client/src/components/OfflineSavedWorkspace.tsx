import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { db, type OfflineColdStartTicket } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import { enterOfflineSavedWorkspace } from "@/lib/offline/coldStartState";
import { Link, useLocation, useSearch } from "wouter";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";
import { OfflineContainers } from "@/pages/containers/OfflineContainers";
import { isOfflineContainersRoute } from "@/pages/containers/savedContainers";
import { OfflineLocationDirectory } from "@/pages/location-inventory/OfflineLocationDirectory";
import { isOfflineLocationDirectoryRoute } from "@/pages/location-inventory/savedLocationDirectory";
import { OfflineQualifiedUnavailable } from "@/components/OfflineQualifiedUnavailable";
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
import { isOfflineStockQueryRoute, type SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewAutoPreparation";

type SavedRead = SavedStockQueryRead;
type Workspace = { ticket: OfflineColdStartTicket; name: string; reads: SavedRead[]; expiresAt: number };

async function availableTickets() {
  const now = Date.now();
  const result: OfflineColdStartTicket[] = [];
  for (const ticket of await db.offlineColdStartTickets.orderBy("verifiedAt").reverse().toArray()) {
    const grant = await getOfflineReadGrant(ticket);
    if (
      ticket.verifiedAt <= now &&
      ticket.expiresAt > now &&
      ticket.expiresAt - ticket.verifiedAt <= 86400000 &&
      grant?.status === "ready" &&
      grant.protection === OFFLINE_VAULT_SCHEME &&
      grant.vaultSalt === ticket.vaultSalt &&
      grant.expiresAt > now
    )
      result.push(ticket);
  }
  return result;
}

async function openWorkspace(ticket: OfflineColdStartTicket, passphrase: string): Promise<Workspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened) return null;
  const identity = opened.identity;
  const assignments = identity["/api/user/companies"];
  const facts = parseVerifiedIdentityResponses(
    identity["/api/auth/me"],
    identity["/api/auth/session-company"],
    assignments,
    ticket.companyId
  );
  if (!facts.userActive || !facts.assigned || facts.userId !== ticket.userId || facts.selectedId !== ticket.companyId)
    return null;
  const grant = await getOfflineReadGrant(ticket);
  if (
    !grant ||
    grant.protection !== OFFLINE_VAULT_SCHEME ||
    grant.status !== "ready" ||
    grant.vaultSalt !== opened.vault.salt ||
    grant.expiresAt <= Date.now()
  )
    return null;
  const rows = await db.offlineReadSnapshots
    .where("[companyId+userId]")
    .equals([ticket.companyId, ticket.userId])
    .toArray();
  const reads: SavedRead[] = [];
  for (const row of rows) {
    if (
      row.companyId !== ticket.companyId ||
      row.userId !== ticket.userId ||
      row.expiresAt <= Date.now() ||
      row.expiresAt > grant.expiresAt ||
      row.cachedAt > Date.now()
    )
      continue;
    try {
      const plain = await openOfflineVaultBody(row.body, opened.vault, row);
      if (row.key.startsWith("page:v1:")) {
        const envelope = JSON.parse(plain);
        const representation = JSON.parse(envelope.representation);
        if (
          typeof representation[0] !== "string" ||
          typeof representation[1] !== "string" ||
          typeof envelope.body !== "string"
        )
          continue;
        reads.push({
          page: representation[0],
          label: representation[1],
          variants: representation[2],
          body: envelope.body,
          cachedAt: row.cachedAt,
          expiresAt: row.expiresAt,
        });
      } else if (
        row.cachedAt === grant.preparedAt &&
        row.expiresAt === grant.expiresAt &&
        !["/api/company-settings", "/api/my-erp-pages"].includes(row.url)
      ) {
        reads.push({ label: row.url, body: plain, cachedAt: row.cachedAt, expiresAt: row.expiresAt });
      }
    } catch {
      /* Invalid or old-key rows are not displayed. */
    }
  }
  const latest = await getOfflineReadGrant(ticket);
  const currentTicket = await db.offlineColdStartTickets.get(ticket.key);
  if (
    !latest ||
    latest.preparedAt !== grant.preparedAt ||
    latest.vaultSalt !== grant.vaultSalt ||
    currentTicket?.sealed !== ticket.sealed ||
    ticket.expiresAt <= Date.now()
  )
    return null;
  const membership = Array.isArray(assignments)
    ? assignments.find((x) => x && Number(x.companyId) === ticket.companyId)
    : null;
  return {
    ticket,
    name: String(membership?.companyName ?? "Company " + ticket.companyId),
    reads,
    expiresAt: Math.min(ticket.expiresAt, grant.expiresAt),
  };
}

/** Isolated read-only viewer: never mounts authenticated ERP providers, never
 * changes the server session and never sends business requests. */
export function OfflineSavedWorkspace() {
  useLayoutEffect(enterOfflineSavedWorkspace, []);
  const generation = useRef(0);
  const [tickets, setTickets] = useState<OfflineColdStartTicket[]>([]);
  const [selected, setSelected] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(Date.now);
  const automaticAttempts = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    const clear = () => {
      generation.current++;
      if (active) {
        setWorkspace(null);
        setPassphrase("");
      }
    };
    void availableTickets()
      .then((items) => {
        if (active) {
          setTickets(items);
          const preferred = Number(localStorage.getItem("selectedCompanyId"));
          setSelected(items.find((ticket) => ticket.companyId === preferred)?.key ?? items[0]?.key ?? "");
        }
      })
      .catch(() => {});
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      setWorkspace((value) => (value && value.expiresAt > current ? value : null));
    }, 1000);
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === "erp_offline_logout_broadcast" ||
        event.key === "erp:permissions-revalidate"
      )
        clear();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      generation.current++;
      clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const unlock = async () => {
    const ticket = tickets.find((item) => item.key === selected);
    if (!ticket || busy) return;
    const attempt = ++generation.current;
    setBusy(true);
    setError("");
    setWorkspace(null);
    try {
      const result = await openWorkspace(ticket, passphrase);
      if (attempt !== generation.current) return;
      if (result) {
        setWorkspace(result);
        setIndex(0);
        setSearch("");
      } else setError("Saved workspace unavailable or expired.");
    } catch {
      setError("Unable to unlock this saved workspace.");
    } finally {
      setPassphrase("");
      setBusy(false);
    }
  };
  useEffect(() => {
    if (workspace || busy || !selected || automaticAttempts.current.has(selected)) return;
    const ticket = tickets.find((item) => item.key === selected);
    if (!ticket) return;
    automaticAttempts.current.add(selected);
    const attempt = ++generation.current;
    setBusy(true);
    setError("");
    void syntheticPreviewDevicePassphrase(ticket)
      .then(async (devicePassphrase) => {
        if (!devicePassphrase) return;
        const result = await openWorkspace(ticket, devicePassphrase);
        if (attempt === generation.current && result) {
          setWorkspace(result);
          setIndex(0);
          setSearch("");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (attempt === generation.current) setBusy(false);
      });
  }, [busy, selected, tickets, workspace]);
  useEffect(() => {
    if (!workspace) return;
    let active = true;
    const verify = async () => {
      try {
        const ticket = await db.offlineColdStartTickets.get(workspace.ticket.key);
        if (active && ticket?.sealed !== workspace.ticket.sealed) {
          generation.current++;
          setWorkspace(null);
        }
      } catch {
        if (active) setWorkspace(null);
      }
    };
    void verify();
    const timer = setInterval(verify, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [workspace?.ticket]);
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
  const read =
    stockQuery ||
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
    netProfit ||
    supplierProfit ||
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
    salesComparison
      ? undefined
      : workspace?.reads[index];
  let rows: Record<string, unknown>[] = [];
  let raw = "";
  if (read && read.expiresAt > Math.max(now, Date.now())) {
    try {
      const value = JSON.parse(read.body);
      const list = Array.isArray(value) ? value : Array.isArray(value?.data) ? value.data : null;
      if (list) rows = list.filter((x: unknown) => x && typeof x === "object" && !Array.isArray(x));
      else raw = JSON.stringify(value, null, 2);
    } catch {
      raw = "Unavailable";
    }
  }
  const columns = [...new Set(rows.slice(0, 100).flatMap((row) => Object.keys(row)))].slice(0, 30);
  const filtered = rows.filter((row) => JSON.stringify(row).toLowerCase().includes(search.toLowerCase()));
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-amber-100 text-black">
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
                Company {ticket.companyId} · {new Date(ticket.verifiedAt).toLocaleString()}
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
          <p>Available until {new Date(workspace.expiresAt).toLocaleString()}</p>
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
            <>
              <select
                className="w-full border rounded p-2 bg-background"
                value={index}
                onChange={(e) => {
                  setIndex(Number(e.target.value));
                  setSearch("");
                }}
              >
                {workspace.reads.map((item, i) => (
                  <option key={i} value={i}>
                    {item.label}
                  </option>
                ))}
              </select>
              {read && <p>Saved at {new Date(read.cachedAt).toLocaleString()}</p>}
              {rows.length > 0 && (
                <>
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search saved records"
                  />
                  <p>{filtered.length} matching records · showing up to 200</p>
                  <div className="overflow-auto">
                    <table className="text-sm border-collapse" data-mobile-matrix>
                      <thead>
                        <tr>
                          {columns.map((key) => (
                            <th className="border p-2" key={key}>
                              {key}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.slice(0, 200).map((row, i) => (
                          <tr key={i}>
                            {columns.map((key) => (
                              <td className="border p-2" key={key}>
                                {typeof row[key] === "object" ? JSON.stringify(row[key]) : String(row[key] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {raw && <pre className="overflow-auto whitespace-pre-wrap text-xs">{raw}</pre>}
            </>
          )}
        </>
      )}
    </main>
  );
}
