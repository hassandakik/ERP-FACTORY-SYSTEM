/** A supplier's statement: figures per company, destination and period, its orders, its links and its export. */
import { screen, waitFor, within } from "@testing-library/react";
import { format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureDownloads } from "../downloads";
import { choose } from "../pageControls";
import { sheetText } from "../workbookSheet";
import { ledgerRow, openSuppliers, openZed, order } from "./suppliersPage";

const LEDGER_PATH = "/api/suppliers/1/unified-ledger";
const kpi = (dialog: HTMLElement, label: string) => within(dialog).getByText(label).parentElement;

describe("transactions", () => {
  it("shows the opening balance, totals and running balance", async () => {
    const dialog = await openZed(openSuppliers());
    expect(within(dialog).getByText("Opening Balance").parentElement).toHaveTextContent("50");
    expect(kpi(dialog, "Total Purchases")).toHaveTextContent("525");
    expect(kpi(dialog, "Total Payments")).toHaveTextContent("200");
    expect(kpi(dialog, "Purchases Qty")).toHaveTextContent("1");
    expect(within(dialog).getByText("Transactions", { selector: "p" }).parentElement).toHaveTextContent("3");
    expect(within(dialog).getByText("Balance", { selector: "p" }).parentElement).toHaveTextContent("375");
    expect(screen.getByText("PAY-2").closest("tr")).toHaveTextContent(/Unassigned.*Payment.*200.*—.*350/);
  });

  it("nets one destination on its own, without the shared opening balance", async () => {
    const page = openSuppliers();
    const dialog = await openZed(page);
    await choose(page, "select-destination-filter", "Second Co");
    expect(within(dialog).queryByText("PAY-2")).toBeNull();
    expect(within(dialog).queryByText("Opening Balance")).toBeNull();
    expect(kpi(dialog, "Destination Net")).toHaveTextContent("500");
    await choose(page, "select-destination-filter", "Unassigned");
    expect(kpi(dialog, "Destination Net")).toHaveTextContent("-175");
    expect(screen.getByText("PAY-2").closest("tr")).toHaveTextContent("-200");
  });

  it("asks for one company's ledger and orders when a company is chosen", async () => {
    const page = openSuppliers();
    await openZed(page);
    await choose(page, "select-company-filter", "Second Co");
    await waitFor(() => {
      const last = page.api.callsTo("GET", LEDGER_PATH).at(-1);
      expect(last?.query.get("companyId")).toBe("2");
    });
    expect(page.api.callsTo("GET", "/api/suppliers/1/purchase-orders").at(-1)?.query.get("companyId")).toBe("2");
  });

  it("hides payments, and says so when nothing else is left", async () => {
    const page = openSuppliers({
      api: (api) => api.get(LEDGER_PATH, [ledgerRow({ docNumber: "PAY-2", voucherType: "Payment", debit: 5 })]),
    });
    await openZed(page);
    await page.user.click(screen.getByTestId("button-hide-payments"));
    expect(screen.getByTestId("button-hide-payments")).toHaveTextContent("Payments hidden (1)");
    expect(screen.getByText("All transactions are payments — toggle off to show them.")).toBeInTheDocument();
  });

  it("limits the list to a period, counting what matched", async () => {
    const today = format(new Date(), "yyyy-MM-dd'T'12:00:00");
    const page = openSuppliers({
      api: (api) =>
        api.get(LEDGER_PATH, [
          ledgerRow({ docNumber: "PAY-2", date: "2020-01-01" }),
          ledgerRow({ docNumber: "NOW-1", date: today, credit: 5 }),
          ledgerRow({ docNumber: "", date: null }),
        ]),
    });
    await openZed(page);
    for (const period of ["today", "this_month", "this_year"]) {
      await page.user.click(screen.getByTestId(`button-date-filter-${period}`));
      expect(screen.getByText("1 result")).toBeInTheDocument();
      expect(screen.getByText("NOW-1")).toBeInTheDocument();
      expect(screen.queryByText("PAY-2")).toBeNull();
    }
    await page.user.click(screen.getByTestId("button-date-filter-yesterday"));
    expect(screen.getByText("0 results")).toBeInTheDocument();
    expect(screen.getByText("No transactions")).toBeInTheDocument();
  });

  it("starts the next supplier with clean filters", async () => {
    const page = openSuppliers();
    await openZed(page);
    await choose(page, "select-destination-filter", "Second Co");
    await page.user.click(screen.getByTestId("tab-purchase-orders"));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await openZed(page);
    expect(screen.getByTestId("select-destination-filter")).toHaveTextContent("All Destinations");
  });
});

describe("purchase orders", () => {
  it("adds charges to each order and lists the newest first", async () => {
    const page = openSuppliers();
    const dialog = await openZed(page);
    await page.user.click(screen.getByTestId("tab-purchase-orders"));
    const rows = within(await within(dialog).findByRole("table"))
      .getAllByRole("row")
      .slice(1);
    expect(rows[0]).toHaveTextContent(/10\/03\/2026.*Second Co.*100/);
    expect(rows[1]).toHaveTextContent(/MSKU1.*10\/02\/2026.*Unassigned.*125/);
    expect(within(dialog).getByText(/2 POs · Grand Total/).parentElement).toHaveTextContent("225");
    await page.user.click(rows[0]);
    expect(page.path()).toBe("/purchase-orders/32/edit");
  });

  it("opens the container from an order", async () => {
    const page = openSuppliers();
    await openZed(page);
    await page.user.click(screen.getByTestId("tab-purchase-orders"));
    await page.user.click(await screen.findByTestId("link-po-container-1"));
    expect(page.path()).toBe("/containers/71");
  });

  it("says when there are none", async () => {
    const page = openSuppliers({ api: (api) => api.get("/api/suppliers/1/purchase-orders", []) });
    await openZed(page);
    await page.user.click(screen.getByTestId("tab-purchase-orders"));
    expect(await screen.findByText("No purchase orders")).toBeInTheDocument();
  });

  it("filters the orders by column and keeps the full total", async () => {
    const page = openSuppliers({
      api: (api) => api.get("/api/suppliers/1/purchase-orders", [order(1), order(2, { companyName: "Second Co" })]),
    });
    const dialog = await openZed(page);
    await page.user.click(screen.getByTestId("tab-purchase-orders"));
    await page.user.click(await screen.findByTestId("supplier-pos-desktop-company"));
    const filter = await screen.findByRole("dialog", { name: "Company column filter" });
    await page.user.click(within(filter).getByRole("checkbox", { name: "Second Co" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText(/Showing 1 of 2 purchase orders/)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 POs · Grand Total/).parentElement).toHaveTextContent("200");
    await page.user.click(screen.getByRole("button", { name: "Clear column filters" }));
    expect(screen.queryByText(/Showing 1 of 2/)).toBeNull();
  });
});

describe("following a transaction", () => {
  it("opens a payment in the voucher form and a purchase's container", async () => {
    const page = openSuppliers();
    await openZed(page);
    await page.user.click(screen.getByTestId("link-transaction-1"));
    expect(page.path()).toBe("/vouchers?edit=12&tab=payment");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await openZed(page);
    await page.user.click(screen.getByTestId("link-container-0"));
    expect(page.path()).toBe("/containers/71");
  });

  it("stays put when the record belongs to a company this person cannot open", async () => {
    const page = openSuppliers();
    await openZed(page);
    await page.user.click(screen.getByTestId("link-transaction-2"));
    expect(await screen.findByText("Could not switch company")).toBeInTheDocument();
    expect(page.path()).toBe("/suppliers");
  });
});

describe("exporting the statement", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => downloads.restore());

  it("writes the shown destination's lines, unassigned ones named", async () => {
    const page = openSuppliers();
    await openZed(page);
    await choose(page, "select-destination-filter", "Unassigned");
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(downloads.files).toHaveLength(1), { timeout: 10_000 });
    expect(downloads.names()[0]).toMatch(/^Zed.?Traders_Ledger.*\.xlsx$/);
    const text = (await sheetText(downloads.files[0].blob, "Supplier Ledger")).join("\n");
    expect(text).toContain("PAY-2");
    expect(text).toContain("SV-3");
    expect(text).not.toContain("PV-1");
  }, 20_000);

  it("says when the filters leave nothing to export", async () => {
    const page = openSuppliers();
    await openZed(page);
    await page.user.click(screen.getByTestId("button-date-filter-yesterday"));
    await page.user.click(screen.getByTestId("button-export-excel"));
    expect(await screen.findByText("No transactions to export")).toBeInTheDocument();
    expect(downloads.files).toHaveLength(0);
  });

  it("is not offered without the Excel permission", async () => {
    await openZed(openSuppliers({ role: "Normal User", permissions: { exp_excel: false } }));
    expect(screen.getByTestId("button-export-excel")).toBeDisabled();
  });
});
