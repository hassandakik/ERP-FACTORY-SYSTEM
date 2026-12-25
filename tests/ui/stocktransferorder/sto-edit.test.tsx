/**
 * Editing a saved transfer in the order view (?edit=<voucherId>): the saved
 * lines load into the order, Update sends the voucher header and the transfer
 * lines, a reference-only voucher is finalised, and quantities can be reduced.
 */
import { screen, waitFor, within } from "@testing-library/react";
import type { FakeApi } from "../fakeApi";
import { respond } from "../pageHarness";
import { EDIT_VOUCHER_ID, EXISTING_TRANSFER, SHIRTS, SHOES, SHOP, TRANSFER_ID, WAREHOUSE, YARD } from "./stoFixtures";
import { expandGroup, openOrder, orderRows, processOrder, waitForOrderRows } from "./stoPage";

function editApi(overrides: { optional?: boolean } = {}) {
  return {
    edit: true,
    api: (api: FakeApi) => {
      api.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, {
        optional: overrides.optional ?? false,
        voucherDate: "2026-11-15",
        description: "Voucher description",
      });
      api.patch(`/api/vouchers/${EDIT_VOUCHER_ID}`, { ok: true });
      api.put(`/api/stock-transfers/${TRANSFER_ID}`, { id: TRANSFER_ID });
      api.post(`/api/vouchers/${EDIT_VOUCHER_ID}/finalize`, { ok: true });
    },
  };
}

describe("Editing a saved Stock Transfer Order", () => {
  it("loads the saved destination, source locations, lines and date", async () => {
    const page = openOrder(editApi());
    expect(await screen.findByRole("heading", { name: "Edit Stock Transfer Order" })).toBeInTheDocument();
    await waitForOrderRows(2);
    expect(orderRows()).toEqual(["ShirtsFrom: Yard | 10 bale", "ShoesFrom: Warehouse | 3 bale"]);
    expect(screen.getByText("Sending to:").nextSibling).toHaveTextContent(SHOP.name);
    expect(screen.getByTestId("button-select-sources")).toHaveTextContent("Source Locations (2)");
    expect(screen.getByTestId("button-select-date")).toHaveTextContent("Nov 15, 2026");
    expect(screen.getByTestId("transfer-order-actions")).toHaveTextContent("2 items · 13 bales");
    expect(screen.queryByTestId("banner-draft-restore")).toBeNull();
    const [transferCall] = page.api.callsTo("GET", "/api/stock-transfers");
    expect(transferCall.query.get("voucherId")).toBe(String(EDIT_VOUCHER_ID));
  });

  it("updates the voucher header and the transfer lines, then returns to the Daybook", async () => {
    const page = openOrder(editApi());
    await waitForOrderRows(2);
    await processOrder(page);

    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.writes()).toEqual([
      {
        method: "PATCH",
        path: `/api/vouchers/${EDIT_VOUCHER_ID}`,
        body: { voucherDate: "2026-11-15", description: "Weekly shop refill" },
      },
      {
        method: "PUT",
        path: `/api/stock-transfers/${TRANSFER_ID}`,
        body: {
          destinationLocationId: SHOP.id,
          notes: "Weekly shop refill",
          items: [
            { stockItemId: SHIRTS.id, sourceLocationId: YARD.id, quantity: 10, rate: 25 },
            { stockItemId: SHOES.id, sourceLocationId: WAREHOUSE.id, quantity: 3, rate: 50 },
          ],
        },
      },
    ]);
    expect(await screen.findByText("Successfully updated stock transfer voucher")).toBeInTheDocument();
  });

  it("sends the version it loaded with the header and the returned one with the lines", async () => {
    const page = openOrder({
      ...editApi(),
      api: (api) => {
        editApi().api(api);
        api.get("/api/stock-transfers", [{ ...EXISTING_TRANSFER, editVersion: "loaded" }]);
        api.patch(`/api/vouchers/${EDIT_VOUCHER_ID}`, { ok: true, editVersion: "header-saved" });
      },
    });
    await waitForOrderRows(2);
    await processOrder(page);
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)[0]).toMatchObject({ expectedVersion: "loaded" });
    expect(page.sent("PUT", `/api/stock-transfers/${TRANSFER_ID}`)[0]).toMatchObject({
      expectedVersion: "header-saved",
    });
  });

  it("explains an update refused because someone else saved the transfer first", async () => {
    const stale = { code: "STALE_DOCUMENT", message: "Someone else saved this document after you opened it." };
    const page = openOrder({
      ...editApi(),
      api: (api) => {
        editApi().api(api);
        api.patch(`/api/vouchers/${EDIT_VOUCHER_ID}`, respond(409, stale));
      },
    });
    await waitForOrderRows(2);
    await processOrder(page);
    expect(
      await screen.findByText(
        "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again."
      )
    ).toBeInTheDocument();
    expect(page.sent("PUT", `/api/stock-transfers/${TRANSFER_ID}`)).toEqual([]);
  });

  it("finalises a reference-only voucher when Optional is switched off", async () => {
    const page = openOrder(editApi({ optional: true }));
    await waitForOrderRows(2);
    const optional = screen.getByRole("switch", { name: "Optional" });
    await waitFor(() => expect(optional).toBeChecked());
    await page.user.click(optional);
    await processOrder(page);
    await waitFor(() => expect(page.sent("POST", `/api/vouchers/${EDIT_VOUCHER_ID}/finalize`)).toEqual([{}]));
    expect(page.writes().map((write) => `${write.method} ${write.path}`)).toEqual([
      `PATCH /api/vouchers/${EDIT_VOUCHER_ID}`,
      `PUT /api/stock-transfers/${TRANSFER_ID}`,
      `POST /api/vouchers/${EDIT_VOUCHER_ID}/finalize`,
    ]);
  });

  it("keeps a reference-only voucher optional when saved as such", async () => {
    const page = openOrder(editApi({ optional: true }));
    await waitForOrderRows(2);
    await waitFor(() => expect(screen.getByRole("switch", { name: "Optional" })).toBeChecked());
    await processOrder(page);
    await waitFor(() => expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)).toHaveLength(1));
    expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)[0]).toEqual({
      voucherDate: "2026-11-15",
      description: "Weekly shop refill",
      optional: true,
    });
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.sent("POST", `/api/vouchers/${EDIT_VOUCHER_ID}/finalize`)).toEqual([]);
  });

  it("reduces a saved line with a negative quantity, but never below zero", async () => {
    const page = openOrder(editApi());
    await waitForOrderRows(2);
    await expandGroup(page, "Clothing");
    await page.user.click(screen.getByTestId(`cell-item-${SHIRTS.id}-loc-${YARD.id}`));
    const dialog = await screen.findByRole("dialog", { name: "Add to Order" });
    const quantity = within(dialog).getByLabelText(/Quantity/);
    expect(quantity).toHaveAttribute("placeholder", "e.g. -1 to reduce");
    await page.user.type(quantity, "-11");
    await page.user.click(within(dialog).getByRole("button", { name: "Reduce Qty" }));
    expect(await screen.findByText("Cannot reduce below 0. Current order quantity is 10.")).toBeInTheDocument();
    await page.user.clear(quantity);
    await page.user.type(quantity, "-4");
    await page.user.click(within(dialog).getByRole("button", { name: "Reduce Qty" }));
    await waitFor(() => expect(orderRows()).toContain("ShirtsFrom: Yard | 6 bale"));
    expect(page.writes()).toEqual([]);
  });

  it("reports a failed update and stays on the order", async () => {
    const page = openOrder({
      ...editApi(),
      api: (api) => {
        editApi().api(api);
        api.put(
          `/api/stock-transfers/${TRANSFER_ID}`,
          respond(409, { message: "Transfer was changed by someone else" })
        );
      },
    });
    await waitForOrderRows(2);
    await processOrder(page);
    expect(await screen.findByText(/Transfer was changed by someone else/)).toBeInTheDocument();
    expect(page.path()).toBe(`/stock-transfer-order?edit=${EDIT_VOUCHER_ID}`);
    expect(orderRows()).toHaveLength(2);
  });

  it("switches to the normal voucher view of the same transfer", async () => {
    const page = openOrder(editApi());
    await page.user.click(await screen.findByTestId("button-switch-to-normal-view"));
    expect(page.path()).toBe(`/vouchers?edit=${EDIT_VOUCHER_ID}&tab=transfer`);
  });
});
