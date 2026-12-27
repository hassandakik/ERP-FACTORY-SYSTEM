/**
 * Factory customers directory: balance summary, the Dr / Cr balance list with
 * its zero-balance, side and search filters, column choice, CSV export and its
 * load states.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { CUSTOMERS, customer, customerPage, openCustomers } from "./customersPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

beforeEach(() => downloads.downloadBlob.mockReset());

const names = () => screen.queryAllByTestId(/^button-open-statement-\d+$/).map((button) => button.textContent);

describe("Factory customers directory", () => {
  it("sums debit and credit balances and lists customers with a balance", async () => {
    openCustomers();
    expect(await screen.findByTestId("metric-customers-total")).toHaveTextContent("4");
    expect(screen.getByTestId("metric-customers-debit")).toHaveTextContent("$ 13,250.50");
    expect(screen.getByTestId("metric-customers-credit")).toHaveTextContent("$ 3,000");
    expect(screen.getByTestId("metric-customers-net")).toHaveTextContent("$ 10,250.50");
    expect(names()).toEqual(["Atlas Traders", "Beta Mills", "Delta Wholesale"]);
    expect(screen.getByTestId("text-customer-balance-1")).toHaveAccessibleName(/^\$\s12,500\.50 debit balance$/);
    expect(screen.getByTestId("text-customer-balance-2")).toHaveAccessibleName(/^\$\s3,000 credit balance$/);
    expect(screen.getByText("+260 977 111")).toBeInTheDocument();
    expect(screen.getByText("4 total customers")).toBeInTheDocument();
  });

  it("shows a net credit with a minus sign", async () => {
    openCustomers({ customers: [customer({ id: 9, legalName: "Owed Co", balance: 420.25, balanceSide: "Cr" })] });
    expect(await screen.findByTestId("metric-customers-net")).toHaveTextContent("−$ 420.25");
  });

  it("shows balances in ZMW when the user switches the display currency", async () => {
    openCustomers({ currency: { base: "USD", display: "ZMW", rate: 25, selected: "ZMW" } });
    const debit = await screen.findByTestId("metric-customers-debit");
    await waitFor(() => expect(debit).toHaveTextContent("K331,262.50"));
    expect(screen.getByTestId("metric-customers-credit")).toHaveTextContent("K75,000.00");
    expect(screen.getByTestId("text-customer-balance-4")).toHaveTextContent("K18,750.00");
  });

  it("reveals settled customers and filters by balance side", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    await page.user.click(screen.getByTestId("button-toggle-zero-balance"));
    expect(names()).toContain("Zero Settled");
    expect(screen.getByTestId("button-toggle-zero-balance")).toHaveTextContent("Hide 0 Balance");

    await page.user.click(screen.getByTestId("button-customer-balance-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Credit balances/ }));
    expect(names()).toEqual(["Beta Mills"]);
    await page.user.click(screen.getByTestId("button-customer-balance-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: /Debit balances/ }));
    expect(names()).toEqual(["Atlas Traders", "Zero Settled", "Delta Wholesale"]);
    await page.user.click(screen.getByTestId("button-customer-balance-filter"));
    await page.user.click(await screen.findByRole("menuitem", { name: /All balances/ }));
    expect(names()).toHaveLength(4);
  });

  it("searches by name, code or phone", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    await page.user.type(screen.getByTestId("input-search-customers"), "C004");
    expect(names()).toEqual(["Delta Wholesale"]);
    await page.user.clear(screen.getByTestId("input-search-customers"));
    await page.user.type(screen.getByTestId("input-search-customers"), "nobody");
    expect(screen.getByText("No customers match your search")).toBeInTheDocument();
  });

  it("hides the balance and actions columns from the Columns menu", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    await page.user.click(screen.getByTestId("button-customer-columns"));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Balance" }));
    expect(screen.queryByRole("columnheader", { name: "Balance" })).toBeNull();
    await page.user.click(screen.getByTestId("button-customer-columns"));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Actions" }));
    expect(screen.queryByTestId("button-edit-customer-1")).toBeNull();
  });

  it("opens a statement and the customer's proformas", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    await page.user.click(screen.getByTestId("button-proformas-customer-2"));
    expect(page.path()).toBe("/factory/invoicing?tab=proformas&customerId=2");
    await page.user.click(screen.getByTestId("button-open-statement-1"));
    expect(page.path()).toBe("/factory/customers/1");
  });

  it("exports the visible customers as CSV with formula text neutralised", async () => {
    const page = openCustomers({
      customers: [...CUSTOMERS, customer({ id: 5, legalName: "=HYPERLINK(1)", balance: 10, balanceSide: "Cr" })],
    });
    await screen.findByTestId("row-customer-5");
    await page.user.click(screen.getByTestId("button-export-customers"));
    expect(downloads.downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toMatch(/^factory-customers.*\.csv$/);
    // A UTF-8 byte-order mark lets Excel read the file as UTF-8.
    expect([...new Uint8Array(await (blob as Blob).arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect((await (blob as Blob).text()).split("\r\n")).toEqual([
      '"Customer Name","Code","Phone","Balance","Balance Type"',
      // Leading "+" is quoted like a formula, so phones keep a leading apostrophe.
      `"Atlas Traders","C001","'+260 977 111","12500.5","Debit"`,
      '"Beta Mills","C002","","3000","Credit"',
      '"Delta Wholesale","C004","","750","Debit"',
      `"'=HYPERLINK(1)","C005","","10","Credit"`,
    ]);
    expect(page.writes()).toEqual([]);
  });

  it("says when there are no customers yet", async () => {
    openCustomers({ customers: [] });
    expect(await screen.findByText("No customers yet")).toBeInTheDocument();
  });

  it("says when every customer is settled", async () => {
    openCustomers({ customers: [customer({ id: 3, legalName: "Zero Settled" })] });
    expect(await screen.findByText("All customers currently have a zero balance")).toBeInTheDocument();
  });

  it("explains a failed load and retries", async () => {
    let reply = respond(500, { message: "Customers service down" });
    const page = openCustomers({ customers: (api) => api.get("/api/factory/customers", () => reply) });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Customers could not be loaded");
    reply = respond(200, customerPage(CUSTOMERS));
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-customer-1")).toBeInTheDocument();
  });
});
