/**
 * Accounts Overview: the account list with its counts and Dr/Cr balances, the
 * search that opens a statement in a new tab, Find Voucher, and the
 * Edit Account dialog that alters a ledger account.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { ACCOUNTS, CASH, accountsApi } from "./accountsFixtures";

function open(api: RenderPageOptions["api"] = (a) => accountsApi(a), options: Partial<RenderPageOptions> = {}) {
  return renderPage(<Accounts />, { route: "/accounts", role: "Admin", api, ...options });
}
const row = (testId: string) => screen.getByTestId(testId);

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("Creating a ledger account", () => {
  it("creates it on the page, under a parent group, and refreshes the list", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.get("/api/ledger-accounts", [
        { id: 40, name: "Operating Costs", subType: "Group" },
        { id: 41, name: "Fuel", subType: null },
      ]);
      api.post("/api/ledger-accounts", { id: 77, companyId: 1, name: "Office Rent" });
    });
    await screen.findByTestId("row-account-customer-7");
    const reads = page.api.callsTo("GET", "/api/accounts/all").length;
    await page.user.click(screen.getByTestId("button-create-account"));
    await page.user.type(await screen.findByTestId("input-name"), "Office Rent");
    await page.user.click(screen.getByTestId("select-account-type"));
    await page.user.click(await screen.findByRole("option", { name: "Equity" }));
    await page.user.click(screen.getByTestId("select-parent"));
    expect(screen.queryByRole("option", { name: "Fuel" })).toBeNull();
    await page.user.click(await screen.findByRole("option", { name: "Operating Costs" }));
    await page.user.click(screen.getByTestId("button-save"));
    await waitFor(() => expect(screen.queryByTestId("dialog-create-ledger")).toBeNull());
    expect(page.sent("POST", "/api/ledger-accounts")).toEqual([
      expect.objectContaining({ name: "Office Rent", accountType: "Equity", parentId: 40, companyId: 1 }),
    ]);
    await waitFor(() => expect(page.api.callsTo("GET", "/api/accounts/all").length).toBeGreaterThan(reads));
  });

  it.each(["View Only", "Create Only"])("is not offered to %s", async (role) => {
    open(undefined, { role });
    await screen.findByTestId("row-account-customer-7");
    expect(screen.queryByTestId("button-create-account")).toBeNull();
  });
});

describe("Accounts Overview list", () => {
  it("lists each account with its signed balance and counts accounts that carry one", async () => {
    open();
    expect(await screen.findByTestId("row-account-customer-7")).toHaveTextContent("Diallo Trading#7Debit$ 1,250.50Dr");
    expect(row("row-account-supplier-4")).toHaveTextContent("Kano Mills#4Credit$ 300Cr");
    expect(screen.queryByTestId("row-account-ledger-9")).toBeNull();
    expect(screen.getByTestId("accounts-total-count")).toHaveTextContent("4");
    expect(screen.getByTestId("accounts-with-balance-count")).toHaveTextContent("3");
    expect(screen.getByTestId("accounts-debit-count")).toHaveTextContent("2");
    expect(screen.getByTestId("accounts-credit-count")).toHaveTextContent("1");
  });

  it("shows zero-balance accounts on request", async () => {
    const page = open();
    await screen.findByTestId("row-account-customer-7");
    await page.user.click(screen.getByTestId("button-show-zero-balances"));
    expect(screen.getByTestId("button-show-zero-balances")).toHaveAttribute("aria-pressed", "true");
    expect(row("row-account-ledger-9")).toHaveTextContent("Old Petty Cash");
  });

  it("filters and sorts the complete account directory without changing overview totals", async () => {
    const page = open();
    await screen.findByTestId("row-account-customer-7");
    expect(screen.getByTestId("account-directory-mobile-name")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("account-directory-desktop-accountId"));
    await page.user.click(await screen.findByRole("button", { name: "Smallest first" }));
    const ordered = screen.getAllByTestId(/^row-account-/).map((entry) => entry.getAttribute("data-testid"));
    expect(ordered).toEqual(["row-account-ledger-3", "row-account-supplier-4", "row-account-customer-7"]);

    await page.user.click(screen.getByTestId("account-directory-desktop-name"));
    const filter = await screen.findByRole("dialog", { name: "Account Name column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Diallo Trading" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

    expect(screen.getByTestId("row-account-customer-7")).toBeInTheDocument();
    expect(screen.queryByTestId("row-account-ledger-3")).toBeNull();
    expect(screen.getByText("Showing 1 matching account rows.")).toBeInTheDocument();
    expect(screen.getByTestId("accounts-total-count")).toHaveTextContent("4");
    expect(screen.getByTestId("accounts-with-balance-count")).toHaveTextContent("3");
  });

  it("asks for book balances as of the period end", async () => {
    const page = open();
    await screen.findByTestId("row-account-customer-7");
    expect(page.api.callsTo("GET", "/api/accounts/all")[0].query.get("balanceBasis")).toBe("book");
  });

  it("reports a failed account load and retries it", async () => {
    let calls = 0;
    const page = open((api) => {
      accountsApi(api);
      api.get("/api/accounts/all", () =>
        calls++ === 0
          ? respond(500, { message: "Ledger service down" })
          : { accounts: ACCOUNTS, asOfDate: "2026-12-03" }
      );
    });
    expect(await screen.findByText(/Ledger service down/)).toBeInTheDocument();
    expect(screen.getByTestId("accounts-total-count")).toHaveTextContent("—");
    await page.user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByTestId("row-account-customer-7")).toBeInTheDocument();
  });

  it("says so when the company has no accounts", async () => {
    open((api) => accountsApi(api, []));
    expect(await screen.findByText("No accounts found.")).toBeInTheDocument();
  });

  it("hides balances from users barred from seeing them", async () => {
    open((api) => {
      accountsApi(api);
      api.get("/api/my-erp-pages", { fullAccess: true, pageKeys: [], hiddenErpCostFields: ["accounts_balances"] });
    });
    expect(await screen.findByTestId("row-account-customer-7")).not.toHaveTextContent("1,250.50");
    expect(screen.queryByTestId("accounts-with-balance-count")).toBeNull();
    expect(screen.queryByTestId("accounts-debit-count")).toBeNull();
    expect(screen.getByTestId("row-account-customer-7")).not.toHaveTextContent("Debit");
  });
});

describe("Accounts Overview search", () => {
  it("filters by name or code and opens the chosen statement in a new tab", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = open();
    await screen.findByTestId("row-account-customer-7");
    await page.user.type(screen.getByTestId("input-accounts-search"), "kano");
    const result = await screen.findByTestId("button-search-account-4");
    expect(screen.queryByTestId("button-search-account-7")).toBeNull();
    await page.user.click(result);
    const url = new URL(String(opened.mock.calls[0][0]), "http://erp.test");
    expect(url.searchParams.get("accountId")).toBe("4");
    expect(url.searchParams.get("accountType")).toBe("supplier");
    expect(opened.mock.calls[0][1]).toBe("_blank");
    opened.mockRestore();
  });

  it("says when nothing matches", async () => {
    const page = open();
    await screen.findByTestId("row-account-customer-7");
    await page.user.type(screen.getByTestId("input-accounts-search"), "zzz");
    expect(await screen.findByText("No accounts found")).toBeInTheDocument();
  });
});

describe("Find Voucher", () => {
  it("searches vouchers and opens the match on its Vouchers tab", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.get("/api/vouchers/search", [
        {
          id: 31,
          voucherType: "Receipt",
          description: "Duties refund",
          totalAmount: "3967",
          voucherDate: "2026-11-20",
        },
      ]);
    });
    await page.user.click(await screen.findByRole("tab", { name: "Find Voucher" }));
    expect(screen.getByText("Find any voucher")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-find-voucher"), "3967");
    const result = await screen.findByTestId("button-voucher-result-31", {}, { timeout: 2000 });
    expect(result).toHaveTextContent("Duties refund");
    expect(result).toHaveTextContent("$ 3,967");
    expect(
      defined(
        page.api.callsTo("GET", "/api/vouchers/search").at(-1),
        "...'GET', '/api/vouchers/search').at(-1)"
      ).query.get("q")
    ).toBe("3967");
    await page.user.click(result);
    expect(page.path()).toBe("/vouchers?edit=31&tab=receipt");
  });

  it("says when no voucher matches", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.get("/api/vouchers/search", []);
    });
    await page.user.click(await screen.findByRole("tab", { name: "Find Voucher" }));
    await page.user.type(screen.getByTestId("input-find-voucher"), "NOPE-1");
    expect(await screen.findByText("No vouchers found", {}, { timeout: 2000 })).toBeInTheDocument();
  });
});

describe("Edit Account dialog", () => {
  it("renames a ledger account without resubmitting its settings", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.put("/api/ledger-accounts/:id", { ...CASH, name: "Main Cash" });
    });
    await page.user.click(await screen.findByTestId("button-edit-account-3"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("— Cash in Hand")).toBeInTheDocument();
    const name = within(dialog).getByTestId("input-alter-name");
    await page.user.clear(name);
    await page.user.type(name, "Main Cash");
    await page.user.click(within(dialog).getByTestId("button-alter-save"));
    await waitFor(() => expect(page.sent("PUT", "/api/ledger-accounts/3")).toHaveLength(1));
    expect(page.sent("PUT", "/api/ledger-accounts/3")[0]).toEqual({ name: "Main Cash" });
    expect(await screen.findByText("Account updated successfully")).toBeInTheDocument();
  });

  it("renames a ledger inside a display-only group without saving a synthetic parent", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.get("/api/accounts/display-layout", {
        nodes: [
          { key: "group:kaz", type: "group", name: "KAZEMBE LAND", parentKey: null, order: 0 },
          { key: "ledger:3", type: "ledger", name: null, parentKey: "group:kaz", order: 0 },
        ],
      });
      api.put("/api/ledger-accounts/:id", { ...CASH, name: "Kazembe Cash" });
    });
    await page.user.click(await screen.findByTestId("row-account-display:group:kaz"));
    await page.user.click(await screen.findByTestId("button-edit-account-3"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("select-alter-parent-group")).toHaveTextContent("No group");
    const name = within(dialog).getByTestId("input-alter-name");
    await page.user.clear(name);
    await page.user.type(name, "Kazembe Cash");
    await page.user.click(within(dialog).getByTestId("button-alter-save"));
    await waitFor(() => expect(page.sent("PUT", "/api/ledger-accounts/3")).toHaveLength(1));
    expect(page.sent("PUT", "/api/ledger-accounts/3")[0]).toEqual({ name: "Kazembe Cash" });
    expect(page.sent("PUT", "/api/accounts/display-layout")).toHaveLength(0);
  });

  it("refuses an empty account name without sending anything", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("button-edit-account-3"));
    const dialog = await screen.findByRole("dialog");
    await page.user.clear(within(dialog).getByTestId("input-alter-name"));
    await page.user.click(within(dialog).getByTestId("button-alter-save"));
    expect(await within(dialog).findByText(/required|at least/i)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("deletes the account only after confirmation", async () => {
    const page = open((api) => {
      accountsApi(api);
      api.delete("/api/ledger-accounts/:id", { success: true });
    });
    await page.user.click(await screen.findByTestId("button-edit-account-3"));
    await page.user.click(within(await screen.findByRole("dialog")).getByTestId("button-alter-delete"));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent('Delete "Cash in Hand"?');
    await page.user.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", "/api/ledger-accounts/3")).toHaveLength(1));
  });

  it("offers no editing to a view-only user", async () => {
    open(undefined, { role: "View Only" });
    await screen.findByTestId("row-account-customer-7");
    expect(screen.queryByTestId("button-edit-account-3")).toBeNull();
  });
});
