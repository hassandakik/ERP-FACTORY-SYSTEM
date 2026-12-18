import { screen, within } from "@testing-library/react";
import { openHistory, salesPage, SEARCH_URL } from "./retail-history-page";

describe("Retail sales history presentation", () => {
  it("shows loading only after a search and keeps receipt details when results arrive", async () => {
    let resolveSearch: (value: ReturnType<typeof salesPage>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof salesPage>>((resolve) => {
      resolveSearch = resolve;
    });
    const page = openHistory({ api: (api) => api.get(SEARCH_URL, () => pending) });

    expect(screen.queryByText("Loading sales history")).toBeNull();
    await page.user.type(await screen.findByTestId("retail-history-receipt"), "1001");
    await page.user.click(screen.getByTestId("retail-history-search"));
    expect(await screen.findByText("Loading sales history")).toBeTruthy();

    resolveSearch(salesPage());
    const cards = await screen.findAllByTestId("retail-history-sale");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("completed")).toBeTruthy();
    expect(within(cards[0]).getByText("Zara · Linen Shirt")).toBeTruthy();
    expect(within(cards[0]).getByText("Sale total")).toBeTruthy();
    expect(screen.queryByText("Loading sales history")).toBeNull();
  });
});
