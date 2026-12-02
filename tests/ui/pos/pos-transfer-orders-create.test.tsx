/**
 * New Transfer dialog (postransferorders/components/CreateTransferDialog.tsx):
 * a multi-location cashier picks source and destination, adds items from the
 * source stock with quantities, and submits the transfer for admin review.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../pageHarness";
import { DEPOT, KIOSK, openTransferOrders } from "./posTransferFixtures";

async function openCreate(options: Parameters<typeof openTransferOrders>[0] = {}) {
  const page = openTransferOrders(options);
  await page.user.click(await screen.findByTestId("button-new-transfer"));
  const dialog = await screen.findByRole("dialog", { name: "New Transfer" });
  return { page, dialog };
}

async function chooseRoute(page: RenderedPage, dialog: HTMLElement) {
  await page.user.click(within(dialog).getByRole("combobox", { name: "From (Source)" }));
  await page.user.click(await screen.findByRole("option", { name: DEPOT.name }));
  await page.user.click(within(dialog).getByRole("combobox", { name: "To (Destination)" }));
  await page.user.click(await screen.findByRole("option", { name: KIOSK.name }));
}

async function addItem(page: RenderedPage, dialog: HTMLElement, search: string, name: RegExp) {
  const field = within(dialog).getByTestId("input-item-search");
  await page.user.clear(field);
  await page.user.type(field, search);
  await page.user.click(await within(dialog).findByRole("button", { name }));
}

describe("New transfer dialog", () => {
  it("lists source stock with quantities, excluding items already added", async () => {
    const { page, dialog } = await openCreate();
    expect(within(dialog).queryByTestId("input-item-search")).toBeNull();
    await chooseRoute(page, dialog);
    await page.user.type(within(dialog).getByTestId("input-item-search"), "s");
    expect(await within(dialog).findByRole("button", { name: /Sugar 50kg\s*12 in stock/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Salt 1kg\s*0 in stock/ })).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: /Sugar 50kg/ }));
    await page.user.type(within(dialog).getByTestId("input-item-search"), "sugar");
    expect(within(dialog).getByText("No matching items found.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `/api/locations/${DEPOT.id}/inventory/light`)).toHaveLength(1);
  });

  it("does not offer the source location as the destination", async () => {
    const { page, dialog } = await openCreate();
    expect(within(dialog).getByRole("combobox", { name: "To (Destination)" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("combobox", { name: "From (Source)" }));
    await page.user.click(await screen.findByRole("option", { name: DEPOT.name }));
    await page.user.click(within(dialog).getByRole("combobox", { name: "To (Destination)" }));
    const options = (await screen.findAllByRole("option")).map((option) => option.textContent);
    expect(options).toEqual([KIOSK.name, "Market Stall"]);
  });

  it("submits the transfer for review with the exact request", async () => {
    const { page, dialog } = await openCreate({
      api: (api) => api.post("/api/stock-transfers", respond(201, { id: 77 })),
    });
    await chooseRoute(page, dialog);
    await addItem(page, dialog, "rice", /Rice 25kg/);
    await addItem(page, dialog, "oil", /Cooking Oil/);
    await page.user.type(within(dialog).getByRole("spinbutton", { name: "Quantity for Rice 25kg" }), "6");
    await page.user.type(within(dialog).getByRole("spinbutton", { name: "Quantity for Cooking Oil" }), "2.5");
    await page.user.type(within(dialog).getByTestId("textarea-notes"), "  weekend restock ");
    await page.user.click(within(dialog).getByRole("button", { name: "Submit for Review" }));

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers")[0]).toEqual({
      sourceLocationId: DEPOT.id,
      destinationLocationId: KIOSK.id,
      notes: "weekend restock",
      items: [
        { stockItemId: 11, stockItemName: "Rice 25kg", sourceLocationId: DEPOT.id, quantity: "6" },
        { stockItemId: 13, stockItemName: "Cooking Oil", sourceLocationId: DEPOT.id, quantity: "2.5" },
      ],
      optional: true,
    });
    expect(await screen.findByText("Transfer created")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps Submit disabled until every line has a positive quantity", async () => {
    const { page, dialog } = await openCreate();
    const submit = within(dialog).getByRole("button", { name: "Submit for Review" });
    expect(submit).toBeDisabled();
    await chooseRoute(page, dialog);
    await addItem(page, dialog, "rice", /Rice 25kg/);
    expect(submit).toBeDisabled();
    await page.user.type(within(dialog).getByRole("spinbutton", { name: "Quantity for Rice 25kg" }), "0");
    expect(submit).toBeDisabled();
    await page.user.click(submit);
    expect(page.writes()).toEqual([]);
  });

  it("removes a line", async () => {
    const { page, dialog } = await openCreate();
    await chooseRoute(page, dialog);
    await addItem(page, dialog, "rice", /Rice 25kg/);
    await page.user.click(within(dialog).getByRole("button", { name: "Remove Rice 25kg" }));
    expect(within(dialog).queryByRole("spinbutton", { name: "Quantity for Rice 25kg" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Submit for Review" })).toBeDisabled();
  });

  it("reports a rejected transfer and keeps the dialog open", async () => {
    const { page, dialog } = await openCreate({
      api: (api) => api.post("/api/stock-transfers", respond(422, { message: "Insufficient stock at Central Depot" })),
    });
    await chooseRoute(page, dialog);
    await addItem(page, dialog, "rice", /Rice 25kg/);
    await page.user.type(within(dialog).getByRole("spinbutton", { name: "Quantity for Rice 25kg" }), "60");
    await page.user.click(within(dialog).getByRole("button", { name: "Submit for Review" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("Insufficient stock at Central Depot")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "New Transfer" })).toBeInTheDocument();
  });
});
