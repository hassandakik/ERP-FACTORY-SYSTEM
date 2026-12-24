/** Saved offload searches and saved location movements: switching between copies, filtering, and refusing bad ones. */
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  OfflineLocationStockMovements,
  parseOfflineLocationStockMovementRoute,
} from "@/pages/OfflineLocationStockMovements";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { renderPage } from "../pageHarness";
import { fill } from "../pageControls";

const NOW = 5000;
const base = { cachedAt: 1000, expiresAt: 9000, variants: [] };

describe("saved offload searches", () => {
  const line = (itemName: string, containerNumber: string, quantity: string) => ({
    itemName,
    containerNumber,
    quantity,
    rate: "2",
    lineTotal: String(Number(quantity) * 2),
    offloadDate: null,
  });
  const saved = (q: string, rows: unknown, over: Partial<SavedStockQueryRead> = {}): SavedStockQueryRead => ({
    ...base,
    page: "/stock",
    label: `/api/offload-item-search?q=${q}`,
    body: typeof rows === "string" ? rows : JSON.stringify(rows),
    ...over,
  });
  const open = (...reads: SavedStockQueryRead[]) =>
    renderPage(<OfflineOffloadItemSearch companyId={7} now={NOW} reads={reads} />);

  it("starts with the newest search, filters it, and drops the filter when another is chosen", async () => {
    const page = open(
      saved("cloth", [line("Cloth", "C-1", "2")]),
      saved("shoe", [line("Shoes", "C-2", "3"), line("Shoe rack", "C-3", "4")], { cachedAt: 2000 })
    );
    expect(screen.getByText("C-2")).toBeInTheDocument();
    fill(screen.getByRole("textbox"), "rack");
    expect(screen.queryByText("C-2")).toBeNull();
    expect(screen.getByText("C-3")).toBeInTheDocument();
    await page.user.selectOptions(
      screen.getByRole("combobox", { name: /saved search/i }),
      screen.getByRole("option", { name: /^cloth/ })
    );
    expect(screen.getByText("C-1")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });

  it.each([
    ["two search words", saved("a&q=b", [line("Cloth", "C-1", "2")])],
    ["an empty search", saved("%20", [line("Cloth", "C-1", "2")])],
    ["an amount that is not a number", saved("cloth", [{ ...line("Cloth", "C-1", "2"), quantity: "many" }])],
    ["a row that is not a line", saved("cloth", [null])],
    ["a damaged copy", saved("cloth", "[")],
  ])("refuses %s", (_reason, copy) => {
    open(copy);
    expect(screen.getByText(/^No Offload Item Search/)).toBeInTheDocument();
    expect(screen.queryByText("C-1")).toBeNull();
  });
});

describe("saved location movements", () => {
  const PATH = "/locations/4/stock-items/9/vouchers/2026/3";
  const QUERY = "startDate=2026-03-01&endDate=2026-03-31";
  const body = {
    stockItem: { id: 9, code: "A1", name: "Apple", uom: "BL" },
    location: { id: 4, code: "WH", name: "Warehouse" },
    year: 2026,
    month: 3,
    monthName: "March",
    transactions: [{ date: "2026-03-05", vchType: "Sales", inwardQty: 0, outwardQty: 2, closingQty: 8 }],
  };
  const route = parseOfflineLocationStockMovementRoute(PATH, "");
  const saved = (value: unknown, over: Partial<SavedStockQueryRead> = {}): SavedStockQueryRead => ({
    ...base,
    page: PATH,
    label: `/api${PATH}?${QUERY}`,
    body: typeof value === "string" ? value : JSON.stringify(value),
    ...over,
  });
  const open = (...reads: SavedStockQueryRead[]) => {
    if (!route) throw new Error("The movements page is not recognised");
    return renderPage(<OfflineLocationStockMovements companyId={7} now={NOW} reads={reads} route={route} />);
  };

  it("shows the newest copy of the month", () => {
    open(saved({ ...body, stockItem: { ...body.stockItem, name: "Older name" } }), saved(body, { cachedAt: 2000 }));
    expect(screen.getByText(/Apple/)).toBeInTheDocument();
    expect(screen.queryByText(/Older name/)).toBeNull();
    expect(screen.getByText("Sales").closest("tr")).toHaveTextContent("8");
  });

  it.each([
    ["another item", saved({ ...body, stockItem: { ...body.stockItem, id: 10 } })],
    [
      "a movement outside the month",
      saved({ ...body, transactions: [{ ...body.transactions[0], date: "2026-04-01" }] }),
    ],
    ["a damaged copy", saved("{")],
    ["another page's copy", saved(body, { page: "/daybook" })],
    ["an expired copy", saved(body, { expiresAt: NOW })],
    ["a copy without dates", saved(body, { label: `/api${PATH}` })],
  ])("refuses %s", (_reason, copy) => {
    open(copy);
    expect(screen.queryByText("Sales")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
