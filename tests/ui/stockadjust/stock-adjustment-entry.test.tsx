/**
 * Production / Consumption voucher entry: the location's stock feeds the item
 * search, picked items bring their average rate, and the quantity and value
 * totals on screen follow the produce and consume lines.
 */
import { screen, waitFor, within } from "@testing-library/react";
import {
  COTTON,
  DENIM,
  addRow,
  chooseLocation,
  openAdjustmentForm,
  pickItem,
  setQuantity,
  setRate,
  setType,
} from "./stockAdjustmentPage";

describe("Stock adjustment entry", () => {
  it("offers every item at zero stock until a location is chosen, then that location's stock", async () => {
    const page = openAdjustmentForm();
    await page.user.click(await screen.findByTestId("input-adjustment-item-0"));
    expect(await screen.findByTestId(`button-adjustment-suggest-item-${COTTON.id}`)).toHaveTextContent(
      "Cotton BaleCOT0@$ 0"
    );
    await page.user.type(screen.getByTestId("input-adjustment-item-0"), "zzz");
    expect(await screen.findByText("Select a location first")).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/locations/:id/inventory")).toEqual([]);

    await chooseLocation(page, "Warehouse");
    await page.user.click(screen.getByTestId("input-adjustment-item-0"));
    const cotton = await screen.findByTestId(`button-adjustment-suggest-item-${COTTON.id}`);
    await waitFor(() => expect(cotton).toHaveTextContent("Cotton BaleCOT40@$ 12.5"));
    expect(screen.getByText("Search Items").closest("div")?.parentElement).toHaveTextContent("Warehouse");
    expect(page.api.callsTo("GET", "/api/locations/:id/inventory").map((call) => call.path)).toEqual([
      "/api/locations/3/inventory",
    ]);
  });

  it("filters the item search and says when nothing matches", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    const cell = screen.getByTestId("input-adjustment-item-0");
    await page.user.click(cell);
    await page.user.type(cell, "den");
    await waitFor(() => expect(screen.queryByTestId(`button-adjustment-suggest-item-${COTTON.id}`)).toBeNull());
    expect(screen.getByTestId(`button-adjustment-suggest-item-${DENIM.id}`)).toBeInTheDocument();
    await page.user.type(cell, "zzz");
    expect(await screen.findByText("No items found")).toBeInTheDocument();
  });

  it("fills the item, its average rate and available stock when an item is picked", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await waitFor(() => expect(screen.getByTestId("input-adjustment-item-0")).toHaveValue("Cotton Bale"));
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveValue(12.5);
    expect(screen.getByTestId("input-adjustment-type-0")).toHaveValue("Consume");
    // The sidebar closes once the item is chosen.
    expect(screen.queryByText("Search Items")).toBeNull();
  });

  it("picks an item by clicking it in the search sidebar", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await page.user.click(screen.getByTestId("input-adjustment-item-0"));
    await page.user.click(await screen.findByTestId(`button-adjustment-suggest-item-${DENIM.id}`));
    await waitFor(() => expect(screen.getByTestId("input-adjustment-item-0")).toHaveValue("Denim Roll"));
    expect(screen.getByTestId("input-adjustment-rate-0")).toHaveValue(30);
  });

  it("totals quantity and value for a consumption-only voucher", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await addRow(page);
    await pickItem(page, 1, "den");
    await setQuantity(page, 1, "2.5");

    // 4 × 12.50 + 2.5 × 30 = 125 consumed.
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 125");
    expect(within(screen.getByTestId("adjustment-actions")).getAllByText("Qty 6.5 · Total $ 125")[0]).toBeVisible();
  });

  it("nets production against consumption on a mixed voucher", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await addRow(page);
    await pickItem(page, 1, "den");
    await setType(page, 1, "p");
    await setQuantity(page, 1, "3");
    await setRate(page, 1, "40");

    expect(screen.getByTestId("input-adjustment-type-1")).toHaveValue("Produce");
    // Produce 3 × 40 = 120, consume 4 × 12.50 = 50 → net 70.
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 70");
    expect(screen.getAllByText("$ 120").length).toBeGreaterThan(0);
    expect(screen.getAllByText("$ 50").length).toBeGreaterThan(0);
  });

  it("drops a removed line from the totals", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await addRow(page);
    await pickItem(page, 1, "den");
    await setQuantity(page, 1, "1");
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 80");

    await page.user.click(screen.getByTestId("button-remove-adjustment-1"));
    expect(screen.getByTestId("text-adjustment-total")).toHaveTextContent("$ 50");
    expect(screen.queryByTestId("input-adjustment-item-1")).toBeNull();
  });
});
