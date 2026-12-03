/**
 * Keyboard movement through the desktop transfer grid: arrows move between
 * cells and lines, Tab moves forward, Enter on the last line opens a new one.
 */
import { screen, waitFor } from "@testing-library/react";
import type { RenderedPage } from "../pageHarness";
import { OIL, RICE, WAREHOUSE, fillRow, openTransferForm } from "./stockTransferPage";

async function twoLines(): Promise<RenderedPage> {
  const page = openTransferForm();
  await fillRow(page, 0, WAREHOUSE.name, RICE.name, "2");
  await page.user.click(screen.getByTestId("button-add-transfer-row-mobile"));
  await fillRow(page, 1, WAREHOUSE.name, OIL.name, "1");
  return page;
}

async function press(page: RenderedPage, from: string, keys: string, to: string): Promise<void> {
  await page.user.click(screen.getByTestId(from));
  await page.user.keyboard(keys);
  await waitFor(() => expect(screen.getByTestId(to)).toHaveFocus());
}

describe("Stock transfer keyboard entry", () => {
  it("moves across the source and item cells", async () => {
    const page = await twoLines();
    await press(page, "input-source-0", "{ArrowRight}", "input-item-name-0");
    await press(page, "input-source-0", "{Tab}", "input-item-name-0");
    await press(page, "input-item-name-0", "{ArrowLeft}", "input-source-0");
    await press(page, "input-item-name-0", "{ArrowRight}", "input-transfer-quantity-0");
    expect(page.writes()).toEqual([]);
  });

  it("moves across the quantity and rate cells", async () => {
    const page = await twoLines();
    await press(page, "input-transfer-quantity-0", "{ArrowLeft}", "input-item-name-0");
    await press(page, "input-transfer-quantity-0", "{ArrowRight}", "input-transfer-rate-0");
    await press(page, "input-transfer-quantity-0", "{Tab}", "input-transfer-rate-0");
    await press(page, "input-transfer-rate-0", "{ArrowLeft}", "input-transfer-quantity-0");
    await press(page, "input-transfer-rate-0", "{Tab}", "input-item-name-1");
    expect(page.writes()).toEqual([]);
  });

  it("moves between lines in the quantity and rate columns", async () => {
    const page = await twoLines();
    await press(page, "input-transfer-quantity-0", "{ArrowDown}", "input-transfer-quantity-1");
    await press(page, "input-transfer-quantity-1", "{ArrowUp}", "input-transfer-quantity-0");
    await press(page, "input-transfer-rate-0", "{ArrowDown}", "input-transfer-rate-1");
    await press(page, "input-transfer-rate-1", "{ArrowUp}", "input-transfer-rate-0");
  });

  it("moves between lines in the source and item columns when nothing matches the search", async () => {
    const page = await twoLines();
    await press(page, "input-source-1", "{Control>}a{/Control}zzz{ArrowUp}", "input-source-0");
    await press(page, "input-source-0", "{Control>}a{/Control}zzz{ArrowDown}", "input-source-1");
    await press(page, "input-item-name-1", "{Control>}a{/Control}zzz{ArrowUp}", "input-item-name-0");
    await press(page, "input-item-name-0", "{Control>}a{/Control}zzz{ArrowDown}", "input-item-name-1");
  });

  it("opens a new line from Enter on the last rate, and the new line starts at its source", async () => {
    const page = await twoLines();
    await press(page, "input-transfer-rate-1", "{Enter}", "input-source-2");
    expect(screen.getByTestId("input-item-name-2")).toHaveValue("");
    expect(screen.getByTestId("transfer-actions")).toHaveTextContent("2 items · 3 qty · $ 33");
  });

  it("clearing an item's text clears the line's item", async () => {
    const page = await twoLines();
    await page.user.click(screen.getByTestId("input-item-name-1"));
    await page.user.clear(screen.getByTestId("input-item-name-1"));
    await page.user.click(screen.getByTestId("input-transfer-notes"));
    await waitFor(() => expect(screen.getByTestId("input-item-name-1")).toHaveValue(""));
    expect(screen.getByTestId("transfer-actions")).toHaveTextContent("1 items");
  });
});
