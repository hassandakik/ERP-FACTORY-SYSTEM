import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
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

it("shows full date subtotals in each currency before and after the 100-group step", async () => {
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
  await page.user.click(screen.getByRole("button", { name: "Load more" }));
  expect(screen.getByTestId(`row-condensed-${date}-JOURNAL`)).toBeVisible();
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

/** Chunks below the first screenful never intersect, as in a browser that has not scrolled. */
class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          isIntersecting: target.hasAttribute("data-rendered"),
          target,
          boundingClientRect: { height: 0 },
        } as IntersectionObserverEntry,
      ],
      this
    );
  }
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

it("applies a Type rule to all 301 loaded entries, renders the complete expanded group and its currency totals separate", async () => {
  vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
  const payments = Array.from({ length: 300 }, (_, i) => ({ ...entry, id: 1000 + i, amountCurrency: "2.5" }));
  const items = [...payments, { ...entry, id: 2000, txType: "RECEIPT", amountCurrency: "9", currencyCode: "EUR" }];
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
  expect(await screen.findByTestId(`row-condensed-${date}-RECEIPT`)).toBeVisible();
  expect(totals().getByText("$750")).toBeVisible();
  expect(totals().getByText("€9")).toBeVisible();

  await page.user.click(screen.getByTestId("factory-daybook-desktop-type"));
  const filter = within(await screen.findByRole("dialog", { name: "Type column filter" }));
  await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
  await page.user.click(await filter.findByRole("checkbox", { name: "Payment" }));
  await page.user.click(filter.getByRole("button", { name: "Apply" }));

  await waitFor(() => expect(screen.queryByTestId(`row-condensed-${date}-RECEIPT`)).toBeNull());
  expect(totals().getByText("$750")).toBeVisible();
  expect(totals().queryByText("€9")).toBeNull();
  const group = within(screen.getByTestId(`row-condensed-${date}-PAYMENT`));
  expect(group.getByText("300")).toBeVisible();

  await page.user.click(screen.getByTestId(`button-toggle-condensed-${date}-PAYMENT`));
  const expanded = () => document.querySelectorAll('[data-testid^="row-expanded-"]').length;
  await waitFor(() => expect(expanded()).toBe(300));
  expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
  expect(expanded()).toBe(300);
  expect(screen.getByTestId("row-expanded-1000")).toBeVisible();
  expect(screen.getByTestId("row-expanded-1299")).toBeVisible();
  vi.unstubAllGlobals();
}, 60_000);
