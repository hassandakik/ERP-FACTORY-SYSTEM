/**
 * ERP POS draft autosave (usePosAutosave): every few seconds a priced sale in
 * progress is saved as a draft, then updated in place; a refused draft is not
 * retried until the sale changes, and view-only accounts never autosave.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import { openErpPos, pickItem, setCell, SHOP } from "./erpPosPage";

const TICK = 3000;

async function pricedLine(page: ReturnType<typeof openErpPos>, quantity = "2") {
  await pickItem(page, 0, "Rice");
  await setCell(page, "Qty, line 1", quantity);
  await setCell(page, "Rate, line 1", "30");
}

describe("ERP POS draft autosave", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setInterval", "clearInterval"] }));
  afterEach(() => vi.useRealTimers());

  it("saves a priced sale as a draft, then updates that draft", async () => {
    const page = openErpPos({
      api: (api) => {
        api.post("/api/pos/drafts", respond(201, { id: 55, locationId: SHOP.id }));
        api.patch("/api/pos/drafts/:id", { id: 55, locationId: SHOP.id });
      },
    });
    await pricedLine(page);
    await vi.advanceTimersByTimeAsync(TICK);
    await waitFor(() => expect(page.sent("POST", "/api/pos/drafts")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/drafts")[0]).toEqual({
      locationId: SHOP.id,
      paymentAccountType: "cash",
      paymentAccountId: null,
      isCreditSale: false,
      notes: "",
      currencyCode: "USD",
      exchangeRate: null,
      items: [{ stockItemId: 1, quantity: "2", rate: "30.000000", amount: "60.00" }],
    });

    // Nothing changed: the next tick does not save again.
    await vi.advanceTimersByTimeAsync(TICK);
    expect(page.writes().filter((w) => w.path.startsWith("/api/pos/drafts"))).toHaveLength(1);

    await setCell(page, "Qty, line 1", "3");
    await vi.advanceTimersByTimeAsync(TICK);
    await waitFor(() => expect(page.sent("PATCH", "/api/pos/drafts/55")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/pos/drafts/55")[0]).toMatchObject({
      items: [{ stockItemId: 1, quantity: "3", rate: "30.000000", amount: "90.00" }],
    });
  });

  it("does not autosave an unpriced line", async () => {
    const page = openErpPos();
    await pickItem(page, 0, "Rice");
    // Picking fills in the last selling price; a line with no rate is not a sale yet.
    await page.user.clear(screen.getByRole("spinbutton", { name: "Rate, line 1" }));
    await vi.advanceTimersByTimeAsync(TICK * 2);
    expect(page.writes()).toEqual([]);
  });

  it("stops retrying a draft the server refused until the sale changes", async () => {
    const page = openErpPos({ api: (api) => api.post("/api/pos/drafts", respond(422, { message: "Bad draft" })) });
    await pricedLine(page);
    await vi.advanceTimersByTimeAsync(TICK);
    await waitFor(() => expect(page.sent("POST", "/api/pos/drafts")).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(TICK * 3);
    expect(page.sent("POST", "/api/pos/drafts")).toHaveLength(1);
    await setCell(page, "Qty, line 1", "5");
    await vi.advanceTimersByTimeAsync(TICK);
    await waitFor(() => expect(page.sent("POST", "/api/pos/drafts")).toHaveLength(2));
  });

  it("never autosaves for a view-only POS account", async () => {
    const page = openErpPos({ user: { posViewOnly: true } });
    await pricedLine(page);
    await vi.advanceTimersByTimeAsync(TICK * 2);
    expect(page.writes()).toEqual([]);
    expect(screen.getByTestId("button-save-sale")).toBeDisabled();
  });
});
