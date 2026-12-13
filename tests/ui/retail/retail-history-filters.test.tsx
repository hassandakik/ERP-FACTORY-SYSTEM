/**
 * Retail sales history filters: a chosen period is sent with the search, and
 * on a phone the filter sheet's Clear filters empties every filter again.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { emulateViewport } from "../viewport";
import { openHistory, searches } from "./retail-history-page";

describe("Retail sales history — filters", () => {
  it("sends the chosen period with the search", async () => {
    const page = openHistory();
    await page.user.click(await screen.findByTestId("retail-history-period"));
    await page.user.click(await screen.findByTestId("period-preset-today"));
    await page.user.click(screen.getByTestId("retail-history-search"));
    await waitFor(() => expect(searches(page)).toHaveLength(1));
    expect(searches(page)[0].dateFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(searches(page)[0].dateTo).toBe(searches(page)[0].dateFrom);
  });

  it("clears every filter from the phone filter sheet", async () => {
    emulateViewport(390);
    const page = openHistory();
    await page.user.click(await screen.findByRole("button", { name: /Filters/ }));
    const sheet = await screen.findByRole("dialog");
    await page.user.type(within(sheet).getByLabelText("Barcode"), "ZR-0001");
    expect(within(sheet).getByLabelText("Barcode")).toHaveValue("ZR-0001");
    await page.user.click(within(sheet).getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(within(sheet).getByLabelText("Barcode")).toHaveValue(""));
  });
});
