/** The smart transfer generator: a preview the user edits, then hands to an optional order. It never posts stock itself. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SmartTransferGeneratorDialog from "@/components/stock-transfer/SmartTransferGeneratorDialog";
import type { SmartPreviewLine, SmartPreviewResponse } from "@/components/stock-transfer/smartTransferGeneratorTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";

const PREVIEW = "/api/stock-transfers/smart-preview";
type ServerLine = Omit<SmartPreviewLine, "clientId" | "manual">;

function line(over: Partial<ServerLine> = {}): ServerLine {
  return {
    stockItemId: 1,
    stockItemName: "Shirts",
    stockItemCode: "A1",
    uom: "BALE",
    stockGroupId: null,
    categoryId: null,
    sourceLocationId: 6,
    sourceLocationName: "Depot",
    availableAtSource: 40,
    sourceCurrentStock: 40,
    sourceReserveQty: 0,
    sourceAverageRate: 12,
    destinationStock: 2,
    otwQty: 1,
    effectiveDestinationStock: 3,
    olderTransferQty: 10,
    newerTransferQty: 15,
    salesAfterOlderTransfer: 8,
    salesAfterNewerTransfer: 9,
    totalSalesSinceOlderTransfer: 17,
    olderSellThroughPercentage: 80,
    newerSellThroughPercentage: 60,
    overallSellThroughPercentage: 68,
    averageSalesPerDay: 1,
    latestSalesPerDay: 1.25,
    estimatedDaysOfStockRemaining: 3,
    classification: "strong_seller",
    classificationLabel: "Strong seller",
    suggestedQuantity: 20,
    itemSuggestedTotal: 20,
    calculatedNeed: 22,
    confidence: 0.9,
    reason: "Sells fast.",
    ...over,
  };
}
function preview(lines: ServerLine[], warnings: string[] = []): SmartPreviewResponse {
  const achieved = lines.reduce((sum, entry) => sum + entry.suggestedQuantity, 0);
  return {
    readOnly: true,
    destinationLocationId: 5,
    destinationLocationName: "Shop",
    sourceLocationIds: [6, 7],
    sourceLocationNames: ["Depot", "Annex"],
    targetQuantity: 50,
    achievedQuantity: achieved,
    shortfallQuantity: 50 - achieved,
    shortfall: achieved < 50,
    lines,
    warnings,
    excludedItems: [],
    history: { newerTransfer: null, olderTransfer: null },
  };
}
const slow = line({
  stockItemId: 2,
  stockItemName: "Shoes",
  stockItemCode: "B2",
  suggestedQuantity: 5,
  classification: "slow_seller",
  classificationLabel: "Slow seller",
});

function renderGenerator(answer: () => object, options: RenderPageOptions = {}) {
  const onImport = vi.fn();
  const onOpenChange = vi.fn();
  const page = renderPage(<SmartTransferGeneratorDialog open onOpenChange={onOpenChange} onImport={onImport} />, {
    ...options,
    api: (api) => {
      api.get("/api/locations", [
        { id: 5, name: "Shop", code: "S" },
        { id: 6, name: "Depot", code: "D" },
        { id: 7, name: "Annex", code: "X" },
      ]);
      api.get("/api/stock-groups", [{ id: 11, name: "Tops" }]);
      api.get("/api/stock-categories", []);
      api.get("/api/stock-items/light", [
        { id: 1, name: "Shirts", code: "A1", uom: "BALE" },
        { id: 3, name: "Coats", code: "C3", uom: "BALE" },
      ]);
      const stock = (quantity: number, rate: number) => ({ quantity, rate, value: quantity * rate });
      api.get("/api/location-summary", {
        stockGroups: [
          {
            id: 11,
            name: "Tops",
            items: [
              { id: 1, code: "A1", name: "Shirts", uom: "BALE", locationData: { 6: stock(40, 12), 7: stock(8, 13) } },
              { id: 3, code: "C3", name: "Coats", uom: "BALE", locationData: { 6: stock(4, 30) } },
            ],
          },
        ],
      });
      api.post(PREVIEW, answer);
      options.api?.(api);
    },
  });
  return { page, onImport, onOpenChange };
}
type Page = ReturnType<typeof renderGenerator>["page"];
const generate = () => screen.getByTestId("button-generate-smart-preview");
const importButton = () => screen.getByTestId("button-import-smart-preview");
async function chooseRoute(page: Page) {
  await page.user.click(await screen.findByRole("checkbox", { name: /Shop/ }));
  await page.user.click(screen.getByRole("checkbox", { name: /Depot/ }));
  await page.user.click(screen.getByRole("checkbox", { name: /Annex/ }));
  await pick(page, "Destination", "Shop");
}

describe("Smart transfer generator", () => {
  it("asks the server with the chosen filters and imports the reviewed lines", async () => {
    const { page, onImport } = renderGenerator(() => preview([line(), slow], ["History is short"]));
    expect(generate()).toBeDisabled();
    await chooseRoute(page);
    // The destination can never also be a source.
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Shop/ })).toBeDisabled();
    await page.user.type(screen.getByLabelText(/Target bales/), "50");
    await retype(page, screen.getByLabelText("Target coverage days"), "30");
    await page.user.click(screen.getByRole("switch", { name: "Include Stock OTW" }));
    await page.user.click(screen.getByRole("button", { name: "All stock groups" }));
    await page.user.click(await screen.findByRole("checkbox", { name: "Tops" }));
    await page.user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "stock groups (1)" })).toBeInTheDocument();
    await page.user.click(generate());

    expect(await screen.findByText("History is short")).toBeInTheDocument();
    expect(page.sent("POST", PREVIEW)).toEqual([
      {
        destinationLocationId: 5,
        sourceLocationIds: [6, 7],
        targetQuantity: 50,
        includeOtw: false,
        stockGroupIds: [11],
        categoryIds: [],
        targetCoverageDays: 30,
      },
    ]);
    await page.user.click(screen.getAllByRole("button", { name: "Details" })[0]);
    expect(screen.getByText("Sells fast.")).toBeInTheDocument();
    await page.user.click(screen.getAllByRole("button", { name: "Details" })[0]);
    expect(screen.queryByText("Sells fast.")).not.toBeInTheDocument();

    const [shirts] = screen.getAllByRole("textbox", { name: "Suggested" });
    fireEvent.change(shirts, { target: { value: "41" } });
    expect(screen.getByText(/requested 41, but only 40 is available/)).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
    fireEvent.change(shirts, { target: { value: "30" } });
    // Another source caps the quantity at what that source holds.
    await page.user.click(screen.getAllByRole("combobox", { name: "Source" })[0]);
    await page.user.click(await screen.findByRole("option", { name: "Annex (8)" }));
    expect(shirts).toHaveValue("8");
    await page.user.click(screen.getAllByRole("button", { name: "Remove" })[1]);
    await page.user.click(importButton());
    expect(onImport).toHaveBeenCalledWith({
      destinationLocationId: 5,
      sourceLocationIds: [6, 7],
      orderItems: [
        {
          stockItemId: 1,
          stockItemName: "Shirts",
          stockItemCode: "A1",
          uom: "BALE",
          sourceLocationId: 7,
          sourceLocationName: "Annex",
          quantity: 8,
          availableQty: 8,
          rate: 13,
        },
      ],
    });
    // Only the read-only preview was requested.
    expect(page.writes()).toHaveLength(1);
  });

  it("starts over when another destination is chosen", async () => {
    const { page, onImport } = renderGenerator(() => preview([line()]));
    await chooseRoute(page);
    await page.user.click(generate());
    expect(await screen.findByTestId("smart-transfer-manual")).toBeInTheDocument();
    await pick(page, "Destination", "Shop");
    expect(screen.getByTestId("smart-transfer-manual")).toBeInTheDocument();
    await pick(page, "Destination", "Annex");
    await waitFor(() => expect(screen.queryByTestId("smart-transfer-manual")).not.toBeInTheDocument());
    expect(onImport).not.toHaveBeenCalled();
  });

  it("adds items by hand within the stock at the source", async () => {
    const { page, onImport } = renderGenerator(() => preview([line()]));
    await chooseRoute(page);
    await page.user.click(generate());
    const manual = within(await screen.findByTestId("smart-transfer-manual"));
    const add = async (item: string, quantity: string) => {
      await page.user.click(manual.getByRole("combobox", { name: "Stock item" }));
      await page.user.click(await screen.findByRole("option", { name: item }));
      await retype(page, manual.getByRole("textbox", { name: "Quantity" }), quantity);
      await page.user.click(manual.getByRole("button", { name: "Add" }));
    };
    await page.user.click(manual.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Select an item and source")).toBeInTheDocument();
    await page.user.click(manual.getByRole("combobox", { name: "Source" }));
    await page.user.click(await screen.findByRole("option", { name: "Depot" }));
    await add("Coats (C3)", "5");
    expect(await screen.findByText("Available after reserve: 4")).toBeInTheDocument();
    await add("Coats (C3)", "3");
    expect(await screen.findByText("Manual item")).toBeInTheDocument();
    // The same item from the same source joins its line, up to the stock there.
    await add("Shirts (A1)", "25");
    await page.user.click(importButton());
    expect(onImport.mock.calls[0][0].orderItems).toMatchObject([
      { stockItemId: 3, quantity: 3, rate: 30, sourceLocationId: 6 },
      { stockItemId: 1, quantity: 40, rate: 12, sourceLocationId: 6 },
    ]);
  });

  it("shows a failed preview, an empty one, and can be cancelled", async () => {
    let answer: object = respond(409, { message: "No completed transfers yet" });
    const { page, onImport, onOpenChange } = renderGenerator(() => answer);
    await chooseRoute(page);
    await page.user.click(generate());
    expect(await screen.findByText("No completed transfers yet")).toBeInTheDocument();
    answer = preview([]);
    await page.user.click(generate());
    expect(await screen.findByText(/No suggested lines/)).toBeInTheDocument();
    expect(importButton()).toBeDisabled();
    answer = preview([line({ classification: "overstocked", classificationLabel: "Overstocked" })]);
    await page.user.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByText("Overstocked")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onImport).not.toHaveBeenCalled();
  });

  it("clears a filter again and says when a filter has no options", async () => {
    const { page } = renderGenerator(() => preview([]));
    await page.user.click(await screen.findByRole("button", { name: "All stock groups" }));
    const tops = await screen.findByRole("checkbox", { name: "Tops" });
    await page.user.click(tops);
    await page.user.click(tops);
    await page.user.click(tops);
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "All stock groups" })).toBeInTheDocument());
    await page.user.click(screen.getByRole("button", { name: "All categories" }));
    expect(await screen.findByText("No options")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("No options")).not.toBeInTheDocument());
  });
});
