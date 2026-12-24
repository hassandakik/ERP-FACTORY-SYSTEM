/** Two saved reports read without a connection: only a current copy of this company's own report is shown. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineNetPositionSummary } from "@/pages/OfflineNetPositionSummary";
import { OfflineStockTransferHistory } from "@/pages/OfflineStockTransferHistory";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { renderPage } from "../pageHarness";
import en from "@/i18n/catalog/saved-report.en.json";

const NOW = 5000;
const UNAVAILABLE = en["saved.transfers.unavailable"];
const read = (page: string, label: string, body: unknown, over: Partial<SavedStockQueryRead> = {}) => ({
  page,
  label,
  body: typeof body === "string" ? body : JSON.stringify(body),
  cachedAt: 1000,
  expiresAt: 9000,
  variants: [],
  ...over,
});

describe("saved net position", () => {
  const LABEL = "/api/offline-reports/net-position-summary?currency=USD";
  const summary = {
    basisVersion: "net-position-canonical-v3-3868",
    companyId: 7,
    currency: "USD",
    asOf: "2026-03-31",
    forUsTotal: 900,
    onUsTotal: 250,
    netPosition: 650,
    netPositionLabel: "We are ahead",
    capturedAt: "2026-04-01T08:00:00.000Z",
  };
  const saved = (body: unknown = summary, label = LABEL, over: Partial<SavedStockQueryRead> = {}) =>
    read("/net-position-details", label, body, over);
  const open = (...reads: SavedStockQueryRead[]) =>
    renderPage(<OfflineNetPositionSummary companyId={7} now={NOW} reads={reads} />);

  it("shows the latest capture", () => {
    open(saved({ ...summary, netPosition: 1, capturedAt: "2026-03-31T08:00:00.000Z" }), saved());
    expect(screen.getByText("650")).toBeInTheDocument();
    expect(screen.getByText("900")).toBeInTheDocument();
    expect(screen.getByText("250")).toBeInTheDocument();
    expect(screen.getByText("We are ahead")).toBeInTheDocument();
    expect(screen.getByText(/^As of 2026-03-31/)).toBeInTheDocument();
  });

  it.each([
    ["another company", saved({ ...summary, companyId: 8 })],
    ["an older calculation basis", saved({ ...summary, basisVersion: "v2" })],
    ["another date than asked for", saved(summary, `${LABEL}&toDate=2026-02-28`)],
    ["another currency", saved(summary, LABEL.replace("USD", "EUR"))],
    ["an unknown filter", saved(summary, `${LABEL}&locationId=3`)],
    ["another page", { ...saved(), page: "/analytics" }],
    ["an expired copy", saved(summary, LABEL, { expiresAt: NOW })],
    ["a filtered variant", saved(summary, LABEL, { variants: ["x"] })],
    ["a damaged copy", saved("{")],
    ["a missing total", saved({ ...summary, onUsTotal: null })],
  ])("refuses %s", (_reason, copy) => {
    open(copy);
    expect(screen.getByText(/^A current-basis Net Position summary wasn’t saved/)).toBeInTheDocument();
    expect(screen.queryByText("650")).toBeNull();
  });
});

describe("saved stock transfers", () => {
  const row = {
    voucherNumber: "ST-1",
    voucherDate: "2026-03-02",
    inventoryApplied: true,
    sourceLocationName: "Depot",
    destinationLocationName: "Shop",
    itemCount: 2,
    stockItemNames: ["Shirts", "Shoes"],
    createdAt: "2026-03-02",
  };
  const saved = (body: unknown, query = "", over: Partial<SavedStockQueryRead> = {}) =>
    read("/sales-tools?tab=transfers", `/api/stock-transfers/list${query}`, body, over);
  const open = (...reads: SavedStockQueryRead[]) => renderPage(<OfflineStockTransferHistory now={NOW} reads={reads} />);

  it("lists the newest saved range with its items and whether stock moved", () => {
    open(
      saved([]),
      saved(
        [row, { ...row, voucherNumber: "ST-2", inventoryApplied: false, stockItemNames: [], itemCount: 5 }],
        "?startDate=2026-03-01&endDate=2026-03-31",
        { cachedAt: 2000 }
      )
    );
    expect(screen.getByText(/2026-03-01/)).toHaveTextContent("2026-03-31");
    const [, first, second] = screen.getAllByRole("row");
    expect(within(first).getByText("Shirts, Shoes")).toBeInTheDocument();
    expect(within(first).getByText("Applied")).toBeInTheDocument();
    expect(within(second).getByText("5")).toBeInTheDocument();
    expect(within(second).getByText("Pending")).toBeInTheDocument();
  });

  it("names an unbounded range", () => {
    open(saved([row]));
    expect(screen.getByText(/all dates.*all dates/)).toBeInTheDocument();
  });

  it.each([
    ["a filtered list", saved([row], "?locationId=2")],
    ["a damaged copy", saved("[")],
    ["something that is not a list", saved({ rows: [row] })],
    ["an expired copy", saved([row], "", { expiresAt: NOW })],
    ["another page", { ...saved([row]), page: "/daybook" }],
  ])("refuses %s", (_reason, copy) => {
    open(copy);
    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText("ST-1")).toBeNull();
  });
});
