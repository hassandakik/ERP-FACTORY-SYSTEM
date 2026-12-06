/**
 * Stock Items column header filters: a sort chosen from a column menu is sent
 * to the server as the encoded headerFilters query and resets to page 1.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { openStockItems, waitForItems } from "./stockItemsPage";

describe("Stock Items – column header filters", () => {
  it("sends a column sort to the server as headerFilters", async () => {
    const page = openStockItems();
    await waitForItems();
    const [trigger] = await screen.findAllByRole("button", { name: /^Filter Name/ });
    await page.user.click(trigger);
    const menu = await screen.findByRole("dialog", { name: "Name column filter" });
    await page.user.click(within(menu).getByRole("button", { name: /A to Z/ }));
    await waitFor(() => {
      const last = page.api
        .callsTo("GET", "/api/stock-items")
        .filter((call) => call.query.has("page") && !call.query.has("headerField"))
        .at(-1);
      expect(last?.query.get("page")).toBe("1");
      expect(last?.query.get("headerFilters")).toBeTruthy();
    });
  });
});
