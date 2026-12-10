import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import FactoryDaybook from "@/pages/factory/daybook/FactoryDaybook";
import { renderPage } from "./pageHarness";

const date = "2026-10-14";
const route = "/factory/daybook";
const entry = {
  id: 81,
  companyId: 1,
  txDate: date,
  txType: "PAYMENT",
  description: "Cash transfer",
  currencyCode: "USD",
  amountCurrency: "2.75",
  amountUsd: "2.75",
  fxRateToUsd: "1",
  optional: false,
  createdBy: null,
  referenceId: null,
  referenceTable: null,
  metaJson: null,
  createdAt: date,
};
const access = { companyId: 1, hasFactoryAccess: true, hiddenCostFields: [] };

beforeEach(() => {
  window.history.replaceState(null, "", route);
  sessionStorage.clear();
  sessionStorage.setItem(
    "factory-daybook-ui-state",
    JSON.stringify({
      periodFilter: { fromDate: date, toDate: date, preset: "custom" },
    })
  );
});

it("derives type choices from the complete list and preserves independent choices for a filtered list", async () => {
  const page = renderPage(<FactoryDaybook />, {
    route,
    appMode: "factory",
    factoryAccess: access,
    api: (api) =>
      api.get("/api/factory/daybook", ({ query }) => {
        if (query.get("filterOptions")) return { types: ["PAYMENT", "JOURNAL"] };
        return { items: [entry], total: 1, page: 1, totalPages: 1, limit: 250 };
      }),
  });
  const toggle = await screen.findByTestId(`button-toggle-condensed-${date}-PAYMENT`);
  expect(page.api.callsTo("GET", "/api/factory/daybook")).toHaveLength(1);
  await page.user.click(toggle);
  expect(await screen.findByTestId("row-expanded-81")).toHaveTextContent("Cash transfer");
  await page.user.click(screen.getByTestId("select-tx-type"));
  await page.user.click(screen.getByRole("option", { name: "Payment" }));
  await waitFor(() =>
    expect(page.api.callsTo("GET", "/api/factory/daybook").some((call) => call.query.has("filterOptions"))).toBe(true)
  );
  await page.user.click(screen.getByTestId("select-tx-type"));
  expect(await screen.findByRole("option", { name: "Journal" })).toBeVisible();
  await page.user.keyboard("{Escape}");
});

it("keeps transaction and type queries idle when access is limited to activity", async () => {
  const page = renderPage(<FactoryDaybook />, {
    route,
    appMode: "factory",
    factoryAccess: { ...access, hiddenCostFields: ["hide_tab_daybook_transactions"] },
  });
  expect(await screen.findByRole("tab", { name: "Edits & Activity" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("tab", { name: "Transactions" })).toBeNull();
  expect(screen.queryByTestId("button-daybook-export")).toBeNull();
  expect(page.api.callsTo("GET", "/api/factory/daybook")).toEqual([]);
});

it("shows full date subtotals in each currency on both sides of the 100-group page boundary", async () => {
  sessionStorage.setItem(
    "factory-daybook-ui-state",
    JSON.stringify({
      periodFilter: { preset: "custom", fromDate: date, toDate: "2027-01-31" },
    })
  );
  const laterDates = Array.from({ length: 99 }, (_, i) => ({
    ...entry,
    id: i + 1,
    txDate: new Date(Date.parse(date) + (i + 1) * 86_400_000).toISOString().slice(0, 10),
  }));
  const items = [
    ...laterDates,
    { ...entry, id: 100, txType: "JOURNAL", amountCurrency: "10" },
    { ...entry, id: 101, txType: "PAYMENT", amountCurrency: "9", currencyCode: "EUR" },
    { ...entry, id: 102, txType: "RECEIPT", amountCurrency: "7" },
  ];
  const page = renderPage(<FactoryDaybook />, {
    route,
    appMode: "factory",
    factoryAccess: access,
    api: (api) => {
      api.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
      api.get("/api/factory/daybook", { items, total: items.length, page: 1, totalPages: 1, limit: 250 });
    },
  });
  const totals = () => within(screen.getByTestId(`row-date-${date}`));
  expect(await screen.findByTestId(`row-condensed-${date}-JOURNAL`)).toBeVisible();
  expect(screen.queryByTestId(`row-condensed-${date}-RECEIPT`)).toBeNull();
  expect(totals().getByText("$17")).toBeVisible();
  expect(totals().getByText("€9")).toBeVisible();
  await page.user.click(screen.getByRole("button", { name: "Next page" }));
  expect(screen.queryByTestId(`row-condensed-${date}-JOURNAL`)).toBeNull();
  expect(screen.getByTestId(`row-condensed-${date}-RECEIPT`)).toBeVisible();
  expect(totals().getByText("$17")).toBeVisible();
  expect(totals().getByText("€9")).toBeVisible();
});

it("hides the full-date subtotals when Daybook amounts are restricted", async () => {
  renderPage(<FactoryDaybook />, {
    route,
    appMode: "factory",
    factoryAccess: access,
    api: (api) => {
      api.get("/api/my-erp-pages", { hiddenErpCostFields: ["daybook_amounts"] });
      api.get("/api/factory/daybook", { items: [entry], total: 1, page: 1, totalPages: 1, limit: 250 });
    },
  });
  const day = await screen.findByTestId(`row-date-${date}`);
  await waitFor(() => expect(within(day).getAllByRole("cell")[2]).toBeEmptyDOMElement());
});
