/**
 * In-stock bales of one article: available / reserved / loading counts, each
 * bale's weight and date, correcting a bale weight with the exact request, the
 * way back, the Status column rule, and the empty, failed and read-only states.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryStockBaleList from "@/pages/factory/FactoryStockBaleList";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const URL = "/api/factory/bale-stock-list";
const BALES = [
  {
    id: 1,
    referenceNumber: "R-1",
    baleCode: "SH-1-001",
    weightKg: "45.5",
    stockEntryDate: "2026-11-03T08:00:00Z",
    finalizedAt: null,
    productionDate: "2026-11-02T08:00:00Z",
    workerName: "Amina",
    lockedInLoading: false,
    blockedByOrder: false,
  },
  {
    id: 2,
    referenceNumber: "R-2",
    baleCode: "SH-1-002",
    weightKg: "44",
    stockEntryDate: null,
    finalizedAt: null,
    productionDate: null,
    workerName: null,
    lockedInLoading: true,
    blockedByOrder: true,
  },
  {
    id: 3,
    referenceNumber: "R-3",
    baleCode: "SH-1-003",
    weightKg: "46.25",
    stockEntryDate: null,
    finalizedAt: "2026-11-05T08:00:00Z",
    productionDate: null,
    workerName: "Joel",
    lockedInLoading: false,
    blockedByOrder: true,
  },
];
const ROUTE =
  "/factory/stock-bale-list?articleCode=SH-1&productName=Shirts&locationId=11&back=%2Ffactory%2Flocation-inventory";

function openList(options: RenderPageOptions & { route?: string } = {}) {
  const route = options.route ?? ROUTE;
  window.history.replaceState(null, "", route);
  return renderPage(<FactoryStockBaleList />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    route,
    api: (api) => {
      api.get(URL, BALES);
      options.api?.(api);
    },
  });
}

function row(ref: string): string[] {
  return within(screen.getByTestId(`row-bale-${ref}`))
    .getAllByRole("cell")
    .map((cell) => cell.textContent ?? "");
}

describe("Factory in-stock bale list", () => {
  it("lists the article's bales with their status counts", async () => {
    const page = openList();
    expect(await screen.findByRole("heading", { name: "In-stock bales — Shirts" })).toBeInTheDocument();
    await screen.findByTestId("row-bale-R-1");
    expect(row("R-1")).toEqual(["R-1", "SH-1-001", "45.50", "02/11/2026", "Amina", "Available"]);
    expect(row("R-2")).toEqual(["R-2", "SH-1-002", "44.00", "—", "—", "Loading"]);
    expect(row("R-3")).toEqual(["R-3", "SH-1-003", "46.25", "05/11/2026", "Joel", "Reserved"]);
    expect(screen.getByText("1 available")).toBeInTheDocument();
    expect(screen.getByText("1 locked in loading")).toBeInTheDocument();
    expect(screen.getByText("1 reserved for order")).toBeInTheDocument();
    expect(Object.fromEntries(page.api.callsTo("GET", URL)[0].query)).toEqual({
      articleCode: "SH-1",
      locationId: "11",
    });
  });

  it("corrects a bale weight with the exact request", async () => {
    const page = openList({ api: (api) => api.patch("/api/factory/bales/:id/weight", { ok: true }) });
    await screen.findByTestId("row-bale-R-1");
    await page.user.click(within(screen.getByTestId("row-bale-R-1")).getByRole("button", { name: /45.50/ }));
    const box = within(await screen.findByRole("dialog", { name: "Correct Bale Weight" }));
    expect(box.getByText("45.500")).toBeInTheDocument();
    const save = box.getByTestId("button-confirm-weight");
    expect(save).toBeDisabled();
    await page.user.type(box.getByLabelText("New weight (kg)"), "0");
    expect(save).toBeDisabled();
    await page.user.type(box.getByLabelText("New weight (kg)"), "{Enter}");
    expect(page.writes()).toEqual([]);
    await page.user.clear(box.getByLabelText("New weight (kg)"));
    await page.user.type(box.getByLabelText("New weight (kg)"), "47.1236");
    await page.user.click(save);
    await waitFor(() => expect(page.sent("PATCH", "/api/factory/bales/1/weight")).toEqual([{ weightKg: "47.124" }]));
    expect(await screen.findByText(/R-1: 45.500 kg → 47.124 kg/)).toBeInTheDocument();
    await waitFor(() => expect(page.api.callsTo("GET", URL)).toHaveLength(2));
  });

  it("reports a refused weight correction", async () => {
    const page = openList({
      api: (api) => api.patch("/api/factory/bales/:id/weight", respond(409, { message: "Bale is invoiced" })),
    });
    await screen.findByTestId("row-bale-R-3");
    await page.user.click(within(screen.getByTestId("row-bale-R-3")).getByRole("button", { name: /46.25/ }));
    await page.user.type(await screen.findByLabelText("New weight (kg)"), "40{Enter}");
    expect(await screen.findByText("Bale is invoiced")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("lets a View Only user look at a weight without saving it", async () => {
    const page = openList({ role: "View Only" });
    await screen.findByTestId("row-bale-R-1");
    await page.user.click(within(screen.getByTestId("row-bale-R-1")).getByRole("button", { name: /45.50/ }));
    await screen.findByRole("dialog", { name: "Correct Bale Weight" });
    expect(screen.queryByTestId("button-confirm-weight")).not.toBeInTheDocument();
  });

  it("narrows the bales by the Status column and keeps every bale in the counts", async () => {
    const page = openList();
    await screen.findByTestId("row-bale-R-1");
    await page.user.click(screen.getByTestId("factory-stock-bales-desktop-status"));
    const filter = within(await screen.findByRole("dialog", { name: "Status column filter" }));
    await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
    await page.user.click(filter.getByRole("checkbox", { name: "Reserved" }));
    await page.user.click(filter.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.queryByTestId("row-bale-R-1")).not.toBeInTheDocument());
    expect(screen.queryByTestId("row-bale-R-2")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-bale-R-3")).toBeInTheDocument();
    expect(screen.getByText("1 available")).toBeInTheDocument();
    expect(screen.getByText("1 locked in loading")).toBeInTheDocument();
  });

  it("lists a bale with no reference, code or readable weight, and says when a rule hides every bale", async () => {
    const page = openList({
      api: (api) =>
        api.get(URL, [...BALES, { ...BALES[0], id: 4, referenceNumber: " ", baleCode: "", weightKg: "unknown" }]),
    });
    await screen.findByTestId("row-bale-R-1");
    // Heading, four bales and the total bar, which counts an unreadable weight as nothing.
    expect(screen.getAllByRole("row")).toHaveLength(6);
    const listed = BALES.reduce((sum, bale) => sum + Number(bale.weightKg), 0);
    expect(document.querySelector("tfoot")).toHaveTextContent(`Total${listed.toFixed(2)}`);
    await page.user.click(screen.getByTestId("factory-stock-bales-desktop-status"));
    const filter = within(await screen.findByRole("dialog", { name: "Status column filter" }));
    await page.user.click(filter.getByRole("button", { name: "Deselect all" }));
    await page.user.click(filter.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No bales match the column filters.")).toBeInTheDocument();
    expect(screen.queryByTestId("row-bale-R-1")).not.toBeInTheDocument();
  });

  it("shows no bales when the list cannot be loaded", async () => {
    openList({ api: (api) => api.get(URL, respond(500, { message: "down" })) });
    expect(await screen.findByText("No in-stock bales")).toBeInTheDocument();
  });

  it("says when the article has no bales in stock and goes back", async () => {
    const page = openList({ api: (api) => api.get(URL, []) });
    expect(await screen.findByText("No in-stock bales")).toBeInTheDocument();
    expect(screen.getByText("No in-stock bales found for SH-1.")).toBeInTheDocument();
    expect(screen.getByText("0 available")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(page.path()).toBe("/factory/location-inventory"));
  });
});
