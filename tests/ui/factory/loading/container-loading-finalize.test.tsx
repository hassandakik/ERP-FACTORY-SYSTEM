/**
 * Closing a container loading: the review against the proforma, finalizing with
 * a date, opening the next loading for what remains, and refusals; plus emptying
 * the container, removing a bale and the loading note.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { bale, BALES, capacity, openScanner, ORDER, order, type ScannerPage } from "./containerLoadingFixtures";

const FINALIZE = `${ORDER}/finalize-loading`;
const line = (articleCode: string, productName: string, requestedQty: number, loaded: number) => ({
  ...capacity.articles[0],
  articleCode,
  normalizedArticleCode: articleCode.toLowerCase(),
  productName,
  requestedQty,
  currentOrderLoadedQty: loaded,
});
const mixedCapacity = {
  ...capacity,
  articles: [
    line("A1", "Shirts", 1, 1),
    line("A2", "Shoes", 1, 3),
    line("A3", "Belts", 5, 2),
    line("A4", "Hats", 4, 0),
  ],
};
const extra = { id: 12, baleReference: "REF-E", baleName: "Curtains", articleCode: "X9", weight: "10" };

async function openReview(page: ScannerPage) {
  await screen.findByTestId("row-bale-10");
  await waitFor(() => expect(screen.getByTestId("button-finalize-loading")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-finalize-loading"));
  return screen.findByRole("dialog");
}

describe("Finalizing a container loading", () => {
  it("reviews each proforma line, then sends the chosen date", async () => {
    const page = openScanner({
      api: (api) => {
        api.get(ORDER, { ...order, bales: [bale, extra] });
        api.get("/api/factory/customer-proformas/5/capacity", mixedCapacity);
        api.post(FINALIZE, { ...order, status: "PENDING_VERIFICATION" });
      },
    });
    await screen.findByTestId("row-extra-X9");
    const review = await openReview(page);
    const row = (code: string) => within(review).getByText(code).closest("tr");
    expect(row("A1")).toHaveTextContent("Loaded");
    expect(row("A2")).toHaveTextContent("Overloaded +2");
    expect(row("A3")).toHaveTextContent("Less Loaded");
    expect(row("A4")).toHaveTextContent("Missing");
    expect(row("X9")).toHaveTextContent("Curtains");
    expect(within(review).getByText(/^2 bales/)).toHaveTextContent("2 bales · 60 kg");

    const date = within(review).getByTestId("input-finalize-date");
    fireEvent.change(date, { target: { value: "" } });
    expect(within(review).getByTestId("button-confirm-finalize")).toBeDisabled();
    fireEvent.change(date, { target: { value: "2026-06-10" } });
    await page.user.click(within(review).getByTestId("button-confirm-finalize"));
    expect(await screen.findByText("Loading has been sent for office verification")).toBeInTheDocument();
    expect(page.sent("POST", FINALIZE)).toEqual([{ txDate: "2026-06-10", overrideLoadingDate: false }]);
    expect(page.path()).toBe("/factory/invoicing?tab=invoices");
  });

  it("finalizes and opens the next loading for the remaining bales", async () => {
    const page = openScanner({
      api: (api) => {
        api.post(FINALIZE, { ...order, status: "PENDING_VERIFICATION", nextLoading: { id: 78, remainingBales: 1 } });
        api.get("/api/factory/customer-orders/78", { ...order, id: 78, containerNotes: null, bales: [] });
      },
    });
    const review = await openReview(page);
    expect(within(review).getByTestId("text-next-loading-remaining")).toBeInTheDocument();
    await page.user.click(within(review).getByTestId("button-finalize-open-next-loading"));
    expect(await screen.findByText("Loading #78 is ready with only 1 remaining bales.")).toBeInTheDocument();
    expect(page.sent("POST", FINALIZE)).toEqual([expect.objectContaining({ createNextLoading: true })]);
    expect(page.path()).toBe("/factory/sales/loading/new?orderId=78");
    expect(await screen.findByTestId("text-no-bales")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("input-loading-note")).toHaveValue(""));
  });

  it("shows totals only for a loading without a proforma, and the server's refusal", async () => {
    const page = openScanner({
      api: (api) => {
        api.get(ORDER, { ...order, proformaIdUsed: null });
        api.get("/api/factory/customer-proformas", []);
        api.post(FINALIZE, respond(422, { message: "The accounting period is closed" }));
      },
    });
    await waitFor(() => expect(screen.getByTestId("text-total-bales")).toHaveTextContent("1"));
    const review = await openReview(page);
    expect(within(review).getByTestId("text-dialog-total-bales")).toHaveTextContent("1");
    expect(within(review).getByTestId("text-dialog-total-weight")).toHaveTextContent("50 kg");
    expect(within(review).queryByTestId("button-finalize-open-next-loading")).toBeNull();
    await page.user.click(within(review).getByTestId("button-confirm-finalize"));
    expect(await screen.findByText("The accounting period is closed")).toBeInTheDocument();
    await page.user.click(within(review).getByTestId("button-cancel-finalize"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("moves a loading that has truck trips to the dispatch comparison", async () => {
    const page = openScanner({
      api: (api) =>
        api.post(
          FINALIZE,
          respond(409, {
            code: "DISPATCH_CONSOLIDATION_REQUIRED",
            message: "DISPATCH_CONSOLIDATION_REQUIRED: This loading has dispatch trips.",
          })
        ),
    });
    const review = await openReview(page);
    await page.user.click(within(review).getByTestId("button-confirm-finalize"));
    expect(await screen.findByText("Continue in Dispatch Comparison")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/loading/dispatch/77/compare");
  });
});

describe("Changing a container loading", () => {
  it.each([
    [1, "1 scanned bale was returned to stock. You can start scanning again."],
    [3, "3 scanned bales were returned to stock. You can start scanning again."],
  ])("empties the container and says how many bales went back (%i)", async (removed, message) => {
    let emptied = false;
    const page = openScanner({
      api: (api) => {
        api.get(ORDER, () => (emptied ? { ...order, bales: [] } : order));
        api.post(`${BALES}/empty`, () => {
          emptied = true;
          return { removed };
        });
      },
    });
    await screen.findByTestId("row-bale-10");
    await page.user.click(await screen.findByTestId("button-empty-container"));
    await page.user.click(await screen.findByTestId("button-confirm-empty-container"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.sent("POST", `${BALES}/empty`)).toEqual([{}]);
    expect(await screen.findByTestId("text-no-bales")).toBeInTheDocument();
  });

  it("keeps the bales when emptying or removing is refused", async () => {
    const page = openScanner({
      api: (api) => {
        api.post(`${BALES}/empty`, respond(403, { message: "You may not empty containers" }));
        api.delete(`${BALES}/:id`, respond(409, { message: "Bale is on a truck" }));
      },
    });
    await screen.findByTestId("row-bale-10");
    await page.user.click(await screen.findByTestId("button-empty-container"));
    await page.user.click(await screen.findByTestId("button-confirm-empty-container"));
    expect(await screen.findByText("You may not empty containers")).toBeInTheDocument();

    const cancel = screen.queryByTestId("button-cancel-empty-container");
    if (cancel) await page.user.click(cancel);
    await page.user.click(screen.getByTestId("button-remove-bale-10"));
    await page.user.click(await screen.findByTestId("button-cancel-remove-bale"));
    await waitFor(() => expect(screen.queryByTestId("dialog-confirm-remove-bale")).toBeNull());
    expect(page.api.callsTo("DELETE", `${BALES}/10`)).toEqual([]);
    await page.user.click(screen.getByTestId("button-remove-bale-10"));
    await page.user.click(await screen.findByTestId("button-confirm-remove-bale"));
    expect(await screen.findByText("Bale is on a truck")).toBeInTheDocument();
    expect(screen.getByTestId("row-bale-10")).toBeInTheDocument();
  });

  it("saves the note, shows a refusal, and leaves for the pending list", async () => {
    let attempts = 0;
    const page = openScanner({
      api: (api) =>
        api.patch(`${ORDER}/loading-note`, () => {
          attempts += 1;
          return attempts === 1 ? respond(400, { message: "Note is too long" }) : { success: true };
        }),
    });
    const note = await screen.findByTestId("input-loading-note");
    await waitFor(() => expect(note).toHaveValue("fragile"));
    await page.user.type(note, ", keep dry");
    await page.user.click(screen.getByTestId("button-save-note"));
    expect(await screen.findByText("Note is too long")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-save-note"));
    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    expect(page.sent("PATCH", `${ORDER}/loading-note`)).toEqual([
      { note: "fragile, keep dry" },
      { note: "fragile, keep dry" },
    ]);
    await page.user.click(screen.getByTestId("button-save-exit"));
    expect(page.path()).toBe("/factory/sales/loading/pending");
  });
});
