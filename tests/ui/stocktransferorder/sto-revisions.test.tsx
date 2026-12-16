/**
 * Revisions of a saved transfer: "Save as Revision" shows the per-line change
 * against the saved order and posts it with the updated lines, and the
 * Revision History panel lists, flags and deletes recorded revisions.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import type { FakeApi } from "../fakeApi";
import { respond } from "../pageHarness";
import { EDIT_VOUCHER_ID, SHIRTS, SHOES, SHOP, TRANSFER_ID, WAREHOUSE, YARD } from "./stoFixtures";
import type { RenderedPage } from "../pageHarness";
import { expandGroup, openOrder, waitForOrderRows } from "./stoPage";

function editWith(extra?: (api: FakeApi) => void) {
  return openOrder({
    edit: true,
    api: (api) => {
      api.patch(`/api/vouchers/${EDIT_VOUCHER_ID}`, { ok: true });
      api.put(`/api/stock-transfers/${TRANSFER_ID}`, { id: TRANSFER_ID });
      api.post(`/api/stock-transfers/${TRANSFER_ID}/revisions`, { id: 902 });
      extra?.(api);
    },
  });
}

async function changeLine(page: RenderedPage, itemId: number, locationId: number, quantity: string) {
  await page.user.click(screen.getByTestId(`cell-item-${itemId}-loc-${locationId}`));
  const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
  await page.user.type(within(dialog).getByLabelText(/Quantity/), `${quantity}{Enter}`);
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add to Order" })).toBeNull());
}

describe("Save as Revision", () => {
  it("shows the change per line and records it with the updated order", async () => {
    const page = editWith();
    await waitForOrderRows(2);
    await expandGroup(page, "Clothing");
    await changeLine(page, SHIRTS.id, YARD.id, "-2");
    await page.user.click(screen.getByTestId("button-save-as-revision"));

    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    expect(dialog).toHaveTextContent("record the changes as Rev 2");
    const row = within(dialog).getByText("Shirts").closest("tr") as HTMLElement;
    expect(
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Shirts", "10", "-2", "8"]);
    await page.user.type(within(dialog).getByLabelText("Note (optional)"), "  Shop sold 2 bales ");
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));

    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.writes()).toEqual([
      {
        method: "PATCH",
        path: `/api/vouchers/${EDIT_VOUCHER_ID}`,
        body: { voucherDate: "2026-11-15", description: "Weekly shop refill", optional: false },
      },
      {
        method: "PUT",
        path: `/api/stock-transfers/${TRANSFER_ID}`,
        body: {
          destinationLocationId: SHOP.id,
          notes: "Weekly shop refill",
          // Editing a line re-sorts the order by source location name.
          items: [
            { stockItemId: SHOES.id, sourceLocationId: WAREHOUSE.id, quantity: 3, rate: 50 },
            { stockItemId: SHIRTS.id, sourceLocationId: YARD.id, quantity: 8, rate: 25 },
          ],
        },
      },
      {
        method: "POST",
        path: `/api/stock-transfers/${TRANSFER_ID}/revisions`,
        body: {
          note: "Shop sold 2 bales",
          items: [
            {
              stockItemId: SHIRTS.id,
              stockItemName: "Shirts",
              sourceLocationId: YARD.id,
              sourceLocationName: "Yard",
              originalQuantity: 10,
              delta: -2,
              newQuantity: 8,
            },
          ],
        },
      },
    ]);
    expect(await screen.findByText("Rev 2 recorded and order updated")).toBeInTheDocument();
  });

  it("has nothing to record when the order is unchanged", async () => {
    const page = editWith();
    await waitForOrderRows(2);
    await page.user.click(screen.getByTestId("button-save-as-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    expect(within(dialog).getByText("No differences detected compared to the saved order.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save Revision" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it("will not record a revision that empties the transfer, and changes nothing", async () => {
    const page = editWith();
    await waitForOrderRows(2);
    await expandGroup(page, "Clothing");
    await changeLine(page, SHIRTS.id, YARD.id, "-10");
    await expandGroup(page, "Footwear");
    await changeLine(page, SHOES.id, WAREHOUSE.id, "-3");
    await page.user.click(screen.getByTestId("button-save-as-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));
    expect(
      await screen.findByText("All items have been removed — cannot save an empty transfer as a revision")
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("blocks a revision that fails validation", async () => {
    const page = editWith();
    await waitForOrderRows(2);
    await expandGroup(page, "Clothing");
    // Raise Shirts at the Yard past the stock the line was loaded with.
    await changeLine(page, SHIRTS.id, YARD.id, "5");
    await page.user.click(screen.getByTestId("button-save-as-revision"));
    expect(await screen.findByText("Shirts from Yard: Requested 15 but only 10 available")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Save as Revision" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("reports a failed revision and stays on the order", async () => {
    const page = editWith((api) =>
      api.post(`/api/stock-transfers/${TRANSFER_ID}/revisions`, respond(500, { message: "Revision store offline" }))
    );
    await waitForOrderRows(2);
    await expandGroup(page, "Clothing");
    await changeLine(page, SHIRTS.id, YARD.id, "-1");
    await page.user.click(screen.getByTestId("button-save-as-revision"));
    const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
    await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));
    expect(await screen.findByText(/Revision store offline/)).toBeInTheDocument();
    expect(page.path()).toBe(`/stock-transfer-order?edit=${EDIT_VOUCHER_ID}`);
  });
});

describe("Revision History", () => {
  it("lists recorded revisions with their changes", async () => {
    const page = editWith();
    await page.user.click(await screen.findByText("Revision History"));
    expect(await screen.findByText("Rev 1")).toBeInTheDocument();
    expect(screen.getByText('"Shop sold 2 bales"')).toBeInTheDocument();
    const shirts = defined(
      screen.getAllByText("Shirts").find((cell) => cell.tagName === "TD"),
      "...find((cell) => cell.tagName === 'TD')"
    ).closest("tr") as HTMLElement;
    expect(
      within(shirts)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Shirts", "Yard", "12", "-2", "10"]);
    const shoes = defined(
      screen.getAllByText("Shoes").find((cell) => cell.tagName === "TD"),
      "...find((cell) => cell.tagName === 'TD')"
    ).closest("tr") as HTMLElement;
    expect(
      within(shoes)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["Shoes", "—", "0", "+3", "3"]);
  });

  it("marks a revision reference-only", async () => {
    const page = editWith((api) => api.patch("/api/stock-transfer-revisions/:id/optional", { ok: true }));
    await page.user.click(await screen.findByText("Revision History"));
    await page.user.click(await screen.findByRole("switch", { name: "Reference Only" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/stock-transfer-revisions/901/optional")).toEqual([{ optional: true }])
    );
  });

  it("deletes a revision only after confirmation", async () => {
    const page = editWith((api) => api.delete("/api/stock-transfer-revisions/:id", { ok: true }));
    await page.user.click(await screen.findByText("Revision History"));
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete Rev 1? This cannot be undone.");
    await page.user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByRole("button", { name: "Delete" }));
    const again = await screen.findByRole("alertdialog");
    await page.user.click(within(again).getByRole("button", { name: /Confirm|Delete|Continue|OK/ }));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/stock-transfer-revisions/901", body: undefined }])
    );
  });

  it("says when no revisions were recorded yet", async () => {
    const page = editWith((api) => api.get(`/api/stock-transfers/${TRANSFER_ID}/revisions`, []));
    await page.user.click(await screen.findByText("Revision History"));
    expect(await screen.findByText(/No revisions yet/)).toBeInTheDocument();
  });
});
