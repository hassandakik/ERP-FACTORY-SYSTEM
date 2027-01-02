/** Analytics: the Assets, Liabilities, Cash, Loans / Banks and Suppliers sections. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { choose } from "../pageControls";
import { respond } from "../pageHarness";
import { findAccount, openAnalytics, rowText, section } from "./analyticsPage";

afterEach(() => vi.restoreAllMocks());

describe("account balances", () => {
  it("adds up a group from its accounts, opens it, and leaves out empty and internal accounts", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openAnalytics();
    expect(await findAccount("Buildings")).toBeInTheDocument();
    expect(rowText(/Buildings/)).toBe("Buildings | $749.50");
    expect(rowText(/^Total/)).toBe("Total | $729.50");
    expect(screen.queryByText("Empty asset")).toBeNull();
    expect(screen.queryByText("Inventory")).toBeNull();
    expect(screen.queryByText("Warehouse")).toBeNull();

    await page.user.click(await findAccount("Buildings"));
    expect(rowText(/Warehouse/)).toBe("Warehouse | $1,000");
    expect(rowText(/Depreciation/)).toBe("Depreciation | -$250.50");
    screen.getByRole("row", { name: /Warehouse/ }).focus();
    await page.user.keyboard("{Enter}");
    expect(open).toHaveBeenCalledWith("/ledger-monthly/11", "_blank");
    await page.user.click(await findAccount("Buildings"));
    expect(screen.queryByText("Warehouse")).toBeNull();
  });

  it("shows credit balances as negative in the other sections, and Escape returns to Assets", async () => {
    const page = openAnalytics();
    await findAccount("Buildings");
    await section(page, "liabilities");
    expect(rowText(/Trade creditors/)).toBe("Trade creditors | 33.3% | -$400");
    expect(screen.queryByText("Insurance - Sam")).toBeNull();
    expect(rowText(/^Total/)).toBe("Total | 100% | -$1,200");
    await section(page, "cash");
    expect(rowText(/^Total Cash/)).toBe("Total Cash | 100% | $55.25");
    await section(page, "loans-banks");
    expect(rowText(/^Total Balance/)).toBe("Total Balance | 100% | $4,180");
    await page.user.keyboard("{Escape}");
    expect(await findAccount("Buildings")).toBeInTheDocument();
  });

  it("can switch section from the phone picker", async () => {
    const page = openAnalytics();
    await choose(page, "select-analytics-section", "Liabilities");
    expect(await findAccount("Trade creditors")).toBeInTheDocument();
  });

  it("says so when a section has no accounts", async () => {
    const page = openAnalytics({ api: (api) => api.get("/api/accounts/all", { rows: [] }) });
    expect(await screen.findByText("No asset accounts found")).toBeInTheDocument();
    for (const [key, text] of [
      ["liabilities", "No liability accounts found"],
      ["cash", "No cash accounts found"],
      ["loans-banks", "No loan or bank accounts found"],
    ]) {
      await section(page, key);
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("does not show a failed load as no accounts and a zero total", async () => {
    let fail = true;
    const page = openAnalytics({
      api: (api) =>
        api.get("/api/accounts/all", () =>
          fail
            ? respond(400, { message: "nope" })
            : [
                {
                  id: "l",
                  accountId: 1,
                  type: "ledger",
                  accountType: "Asset",
                  name: "Van",
                  balance: 5,
                  balanceSide: "Dr",
                },
              ]
        ),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No asset accounts found")).toBeNull();
    expect(screen.queryByText("$0")).toBeNull();
    expect(screen.queryByTestId("button-export-analytics")).toBeNull();
    fail = false;
    await page.user.click(retry);
    expect(await findAccount("Van")).toBeInTheDocument();
  });

  it("opens a Factory customer's own page, and other Factory ledgers in the same tab", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openAnalytics({
      appMode: "factory",
      api: (api) =>
        api.get("/api/factory/analytics/accounts", {
          accounts: [
            { id: "a", accountId: 1, customerId: 9, type: "ledger", accountType: "Asset", name: "Acme", balance: 5 },
            { id: "b", accountId: 2, type: "ledger", accountType: "Asset", name: "Press", balance: 5 },
          ],
        }),
    });
    await page.user.click(await findAccount("Acme"));
    expect(open).toHaveBeenCalledWith("/factory/customers/9", "_blank");
    await page.user.click(await findAccount("Press"));
    expect(page.path()).toBe("/factory/accounts?accountId=2&accountType=ledger");
  });
});

describe("supplier balances", () => {
  it("lists posted ERP balances with their side and the net total", async () => {
    const page = openAnalytics({
      api: (api) =>
        api.get("/api/suppliers/stats", [
          { id: 2, legalName: "Zed", balance: "-40.5" },
          { id: 1, legalName: "Acme", balance: 100 },
          { id: 3, legalName: "Nil", balance: 0 },
        ]),
    });
    await section(page, "suppliers");
    expect(await screen.findByTestId("analytics-supplier-1")).toHaveTextContent("Acme$100.00 Cr");
    expect(screen.getByTestId("analytics-supplier-2")).toHaveTextContent("Zed$40.50 Dr");
    expect(screen.queryByTestId("analytics-supplier-3")).toBeNull();
    expect(rowText(/^Total/)).toBe("Total | $59.50 Cr");

    await page.user.click(screen.getByTestId("button-show-zero-balances"));
    expect(screen.getByTestId("analytics-supplier-3")).toHaveTextContent("Nil$0.00");
    expect(rowText(/^Total/)).toBe("Total | $59.50 Cr");
    await page.user.click(screen.getByTestId("button-hide-zero-balances"));
    expect(screen.queryByTestId("analytics-supplier-3")).toBeNull();
    expect(screen.queryByTestId("analytics-period-filter")).toBeNull();
  });

  it("leaves settled suppliers out for a properties company", async () => {
    const page = openAnalytics({
      company: { companyType: "properties" },
      api: (api) =>
        api.get("/api/suppliers/stats", [
          { id: 1, legalName: "Acme", balance: 100 },
          { id: 2, legalName: "Zed", balance: "-40.5" },
          { id: 3, legalName: "Nil", balance: 0 },
        ]),
    });
    await section(page, "suppliers");
    expect(await screen.findByTestId("analytics-supplier-1")).toBeInTheDocument();
    expect(screen.getByTestId("analytics-supplier-2")).toBeInTheDocument();
    expect(screen.queryByTestId("analytics-supplier-3")).toBeNull();
    expect(rowText(/^Total/)).toBe("Total | $59.50 Cr");
  });

  it("says every supplier has a zero balance instead of none found", async () => {
    const page = openAnalytics({
      api: (api) => api.get("/api/suppliers/stats", [{ id: 3, legalName: "Nil", balance: 0 }]),
    });
    await section(page, "suppliers");
    expect(await screen.findByText("All suppliers have a zero balance")).toBeInTheDocument();
    expect(screen.getByTestId("notice-hidden-zero-balances")).toHaveTextContent(
      "1 supplier with a zero balance is hidden"
    );
  });

  it("does not turn an unknown Factory balance into zero", async () => {
    const page = openAnalytics({
      appMode: "factory",
      api: (api) =>
        api.get("/api/factory/suppliers/with-balances", [
          { id: 1, name: "Acme", totalValue: "10", usdEquivalentBalance: "12" },
          { id: 2, name: "Beta", totalValue: null, usdEquivalentBalance: null },
        ]),
    });
    await section(page, "suppliers");
    expect(await screen.findByTestId("analytics-supplier-1")).toHaveTextContent("Acme$10.00 Cr-$12.00");
    expect(screen.getByTestId("analytics-supplier-2")).toHaveTextContent("BetaUnavailableUnavailable");
    expect(rowText(/^Total/)).toContain("Unavailable");
  });

  it("offers a retry after a failure and says when there are none", async () => {
    let fail = true;
    const page = openAnalytics({
      api: (api) => api.get("/api/suppliers/stats", () => (fail ? respond(400, { message: "no" }) : [])),
    });
    await section(page, "suppliers");
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    await page.user.click(retry);
    await waitFor(() => expect(screen.getByText("No suppliers found")).toBeInTheDocument());
  });
});
