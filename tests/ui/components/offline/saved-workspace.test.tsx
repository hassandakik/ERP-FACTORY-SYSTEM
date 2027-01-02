/**
 * The offline saved workspace: a prepared company opened with its passphrase, read only.
 * Tickets, grants and encrypted snapshots are written by the real offline modules into
 * in-memory storage.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineSavedWorkspace } from "@/components/OfflineSavedWorkspace";
import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { isSavedWorkspaceOpen } from "@/lib/offline/coldStartState";
import { saveVerifiedOfflineReadBatch, verifyOfflineReadScope } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { renderPage } from "../../pageHarness";
import { installMemoryOfflineDb, type MemoryOfflineDb } from "../../offline/memoryOfflineDb";

const PASSPHRASE = "saved-workspace-passphrase";
const USER = "owner-1";
let store: MemoryOfflineDb;

/** Prepare one company online, as the preparation screen does. */
async function prepare(companyId: number, companyName: string, reads: Record<string, unknown>) {
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(companyId);
  const identity: Record<string, unknown> = {
    "/api/auth/me": { id: USER, currentRole: "Company Owner", active: true },
    "/api/auth/session-company": { companyId },
    "/api/user/companies": [{ companyId, companyName, role: "Company Owner", companyActive: true }],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => Response.json(identity[String(input)]))
  );
  try {
    if (!(await verifyOfflineReadScope(companyId))) throw new Error("the company was not verified");
  } finally {
    vi.unstubAllGlobals();
  }
  const snapshots = Object.entries(reads).map(([url, value]) => ({ url, body: JSON.stringify(value) }));
  await saveVerifiedOfflineReadBatch({ companyId, userId: USER, snapshots, total: snapshots.length }, PASSPHRASE);
}

const SAVED = {
  "/api/inventory": [
    { id: 1, name: "Shirts", group: { id: 3 } },
    { id: 2, name: "Trousers", group: null },
  ],
  "/api/company-settings": { baseCurrency: "USD" },
  "/api/locations": { data: [{ id: 5, name: "Warehouse" }] },
};

beforeEach(() => {
  store = installMemoryOfflineDb();
});

afterEach(() => vi.setSystemTime(new Date("2026-06-15T12:00:00")));

async function open(route = "/") {
  const page = renderPage(<OfflineSavedWorkspace />, { route });
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Prepared company" })).not.toHaveValue(""));
  await page.user.type(screen.getByLabelText("Offline passphrase"), `${PASSPHRASE}{Enter}`);
  await screen.findByText(/^Available until/);
  return page;
}

describe("Opening a prepared company", () => {
  it("shows the saved records, searches them and sends nothing", async () => {
    await prepare(1, "Harness Trading", SAVED);
    const page = await open();
    expect(screen.getByRole("heading", { name: "Harness Trading" })).toBeInTheDocument();
    expect(isSavedWorkspaceOpen()).toBe(true);
    const picker = screen.getByRole("combobox", { name: "Saved records" });
    expect(
      within(picker)
        .getAllByRole("option")
        .map((option) => option.textContent)
    ).toEqual(["/api/inventory", "/api/locations"]);
    expect(screen.getByRole("cell", { name: "Shirts" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: '{"id":3}' })).toBeInTheDocument();
    await page.user.type(screen.getByRole("textbox", { name: "Search saved records" }), "trous");
    expect(screen.queryByRole("cell", { name: "Shirts" })).not.toBeInTheDocument();
    await page.user.selectOptions(picker, "/api/locations");
    expect(await screen.findByRole("cell", { name: "Warehouse" })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByRole("button", { name: "Lock / switch company" }));
    expect(await screen.findByRole("heading", { name: "Open a prepared company" })).toBeInTheDocument();
    page.unmount();
    expect(isSavedWorkspaceOpen()).toBe(false);
  });

  it("refuses a wrong passphrase and clears it", async () => {
    await prepare(1, "Harness Trading", SAVED);
    const page = renderPage(<OfflineSavedWorkspace />);
    const button = await screen.findByRole("button", { name: "Open saved data" });
    expect(button).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("combobox")).not.toHaveValue(""));
    await page.user.type(screen.getByLabelText("Offline passphrase"), "not the passphrase{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/workspace/);
    expect(screen.getByLabelText("Offline passphrase")).toHaveValue("");
  });

  it("offers no company once the saved access has expired", async () => {
    await prepare(1, "Harness Trading", SAVED);
    vi.setSystemTime(new Date("2026-06-17T12:00:00"));
    renderPage(<OfflineSavedWorkspace />);
    await screen.findByRole("button", { name: "Open saved data" });
    expect(screen.queryAllByRole("option")).toEqual([]);
  });

  it("switches to another prepared company", async () => {
    await prepare(1, "Harness Trading", SAVED);
    await prepare(2, "North Branch", { "/api/locations": [{ id: 9, name: "North shop" }] });
    const page = await open();
    await page.user.click(screen.getByRole("button", { name: "Switch to Company 2" }));
    await page.user.type(await screen.findByLabelText("Offline passphrase"), PASSPHRASE);
    await page.user.click(screen.getByRole("button", { name: "Open saved data" }));
    expect(await screen.findByRole("heading", { name: "North Branch" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "North shop" })).toBeInTheDocument();
  });
});

describe("Closing by itself", () => {
  const closed = () => screen.findByRole("heading", { name: "Open a prepared company" });

  it("closes when the saved access expires", async () => {
    await prepare(1, "Harness Trading", SAVED);
    await open();
    vi.setSystemTime(new Date("2026-06-17T12:00:00"));
    expect(await closed()).toBeInTheDocument();
  });

  it("closes when another tab signs out", async () => {
    await prepare(1, "Harness Trading", SAVED);
    await open();
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    expect(screen.getByText(/^Available until/)).toBeInTheDocument();
    window.dispatchEvent(new StorageEvent("storage", { key: "erp_offline_logout_broadcast" }));
    expect(await closed()).toBeInTheDocument();
  });

  it("closes when its access was removed from this device", async () => {
    await prepare(1, "Harness Trading", SAVED);
    await open();
    store.offlineColdStartTickets.rows.clear();
    expect(await closed()).toBeInTheDocument();
  });
});

describe("Saved pages", () => {
  it.each(["/item-market-analysis", "/supplier-profit-reconciliation"])(
    "does not offer the hidden page %s",
    async (route) => {
      await prepare(1, "Harness Trading", SAVED);
      await open(route);
      expect(screen.queryByRole("link", { name: "Item Market" })).not.toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Saved records" })).toBeInTheDocument();
    }
  );

  it.each([
    ["/stock?tab=query", "Stock Query", "Stock Query page 1 was not saved"],
    ["/stock?tab=items", "Stock Items", "Stock Items page 1 wasn’t saved"],
    ["/stock?tab=offload", "Offload Search", "No Offload Item Search was saved"],
    ["/daybook", "Daybook", "Daybook page 1 wasn’t saved"],
    ["/containers", "Containers", "The active Containers directory wasn’t saved"],
    ["/inventory?tab=by-location", "Inventory by Location", "Saved location directory and complete stock-row capture"],
    ["/inventory?tab=on-the-way&view=combined", "Combined Inventory", "No complete Combined I"],
    ["/accounts", "Accounts", "This directory wasn’t saved"],
    ["/parties", "Parties", "Saved party balances · read only"],
    ["/pos-customers", "POS Customers", "Saved customer balances"],
    ["/pos-daybook?date=2026-06-14", "POS Daybook", "one exact authorized date window"],
    ["/pos-price-list", "Price List", "Saved read-only price lists"],
    ["/stock-in-sales-report", "Stock & Sales", "Stock & Sales Report"],
    ["/sales-tools?tab=transfers", "Transfer History", "No exact saved transfer history"],
    ["/vouchers", "Vouchers", "No exact saved voucher-history period"],
    ["/closing-stock-summary", "Closing Stock", "Saved quantity-only summary"],
    ["/location-summary", "Location Summary", "Saved quantity-only summary"],
    ["/net-position-details", "Net Position", "Saved authoritative USD summary"],
    ["/opening-stock", "Opening Stock", "Saved configured item-master opening quantities"],
  ])("opens %s as %s", async (route, label, shown) => {
    await prepare(1, "Harness Trading", SAVED);
    await open(route);
    const nav = screen.getByRole("navigation", { name: "Offline ERP pages" });
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
      .map((link) => link.textContent);
    expect(current).toEqual([label]);
    expect(screen.getByRole("main")).toHaveTextContent(shown);
    expect(screen.queryByRole("combobox", { name: "Saved records" })).not.toBeInTheDocument();
  });

  it.each([
    ["/net-profit-report", "No authorized Net Profit statement was saved"],
    ["/sales-report", "An exact aggregate Sales Report wasn’t saved"],
    ["/sales-report/comparison", "No exact authorized Sales Comparison was saved"],
    ["/sales-report/detail?startDate=2026-06-01&endDate=2026-06-14", "No exact bounded detail page was saved"],
    ["/closing-stock/3?name=Shirts", "This stock group wasn’t saved"],
    ["/opening-stock/3?name=Shirts", "A complete item response for this stock group wasn’t saved"],
    ["/locations/5/stock-items/2/vouchers/2026/6", "This exact item, location, and month wasn’t saved"],
    ["/ledger-monthly/7", "A complete full-year summary for this exact ledger account wasn’t saved"],
    ["/ledger-vouchers/7/2026/6", "An exact complete-month summary for this ledger account wasn’t saved"],
  ])("opens the report %s instead of the raw records", async (route, shown) => {
    await prepare(1, "Harness Trading", SAVED);
    await open(route);
    expect(screen.getByRole("main")).toHaveTextContent(shown);
    expect(screen.queryByRole("combobox", { name: "Saved records" })).not.toBeInTheDocument();
  });
});
