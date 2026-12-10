/**
 * Credit Note tab of the Vouchers page: pick a location, add returned items
 * at their refund rate, see the refund and inventory totals, and post the note
 * against a cash or bank account.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { BANK, CASH, openVouchers } from "./voucherJournalPage";

const WAREHOUSE = { id: 4, code: "WH", name: "Main Warehouse" };
const SUGAR = { id: 81, code: "SG-1", name: "Sugar 50kg", uom: "BAG" };
const RICE = { id: 82, code: "RC-1", name: "Rice 25kg", uom: "BAG" };

function openCreditNotes(extra: RenderPageOptions = {}) {
  return openVouchers("creditnote", {
    ...extra,
    api: (api) => {
      api.get("/api/locations", [WAREHOUSE]);
      api.get("/api/stock-items/light", [SUGAR, RICE]);
      api.get("/api/locations/:id/inventory", [{ stockItemId: SUGAR.id, quantity: "30", averageRate: "42.5" }]);
      extra.api?.(api);
    },
  });
}

async function chooseWarehouse(page: ReturnType<typeof openCreditNotes>) {
  await page.user.click(await screen.findByRole("combobox", { name: "Location" }));
  await page.user.click(await screen.findByRole("option", { name: WAREHOUSE.name }));
  await waitFor(() => expect(page.api.callsTo("GET", "/api/locations/4/inventory")).toHaveLength(1));
}

const refundTotal = () => screen.getByText(/Refund Total:/).textContent ?? "";

describe("Credit note", () => {
  it("lists the catalogue with the chosen location's stock and average cost", async () => {
    const page = openCreditNotes();
    await chooseWarehouse(page);
    const sugar = await screen.findByTestId(`item-${SUGAR.id}`);
    await waitFor(() => expect(sugar).toHaveTextContent("30 BAG"));
    expect(sugar).toHaveTextContent("Avg Cost: 42.5");
    expect(screen.getByTestId(`item-${RICE.id}`)).toHaveTextContent("0 BAG");
  });

  it("asks for a location before an item can be added", async () => {
    const page = openCreditNotes();
    await page.user.click(await screen.findByTestId(`item-${SUGAR.id}`));
    expect(await screen.findByText("Please select a location first")).toBeInTheDocument();
    expect(screen.queryByTestId("credit-note-item-0")).toBeNull();
  });

  it("adds returned items at the average cost or a typed refund rate and totals them", async () => {
    const page = openCreditNotes();
    await chooseWarehouse(page);
    await page.user.click(await screen.findByTestId(`item-${SUGAR.id}`));
    const quantity = screen.getByTestId("input-item-quantity");
    await page.user.clear(quantity);
    await page.user.type(quantity, "3");
    await page.user.type(screen.getByTestId("input-refund-rate"), "40");
    await page.user.click(screen.getByTestId(`item-${SUGAR.id}`));

    const first = screen.getByTestId("credit-note-item-0");
    const second = screen.getByTestId("credit-note-item-1");
    // Qty, refund rate, refund amount, inventory cost (input), inventory value.
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells(first).slice(2, 5)).toEqual(["1 BAG", "42.5", "42.5"]);
    expect(within(first).getByRole("textbox", { name: "Inventory cost for Sugar 50kg" })).toHaveValue("42.50");
    expect(cells(second).slice(2, 5)).toEqual(["3 BAG", "40", "120"]);
    expect(cells(second)[6]).toBe("127.5");
    // 1 × 42.50 + 3 × 40.00 refunded, against 4 × 42.50 of stock value.
    expect(refundTotal()).toMatch(/\$ 162\.5$/);
    expect(screen.getByText(/Inventory Value:/)).toHaveTextContent("Inventory Value: 170");
    expect(screen.getByText(/Variance:/)).toHaveTextContent("(Variance: -7.5)");

    await page.user.click(within(second).getByRole("button", { name: "Remove Sugar 50kg" }));
    await waitFor(() => expect(refundTotal()).toMatch(/\$ 42\.5$/));
  });

  it("posts the note with the exact request", async () => {
    const page = openCreditNotes({
      api: (api) => api.post("/api/credit-notes", respond(201, { message: "Credit note CN-7 created" })),
    });
    await chooseWarehouse(page);
    await page.user.click(await screen.findByTestId(`item-${SUGAR.id}`));
    await page.user.click(screen.getByTestId("input-credit-note-account"));
    await page.user.click(await screen.findByRole("option", { name: new RegExp(CASH.name) }));
    await page.user.type(screen.getByTestId("input-credit-note-description"), "Torn bag");
    const date = (screen.getByTestId("input-credit-note-date") as HTMLInputElement).value;
    await page.user.click(screen.getByTestId("button-create-credit-note"));

    await waitFor(() => expect(page.sent("POST", "/api/credit-notes")).toHaveLength(1));
    expect(page.sent("POST", "/api/credit-notes")[0]).toEqual({
      voucherDate: date,
      cashAccountId: CASH.id,
      cashAccountType: "ledger",
      description: "Torn bag",
      currency: "USD",
      noteType: "Credit Note",
      items: [
        { stockItemId: SUGAR.id, locationId: WAREHOUSE.id, quantity: "1", refundRate: "42.50", inventoryCost: "42.50" },
      ],
    });
    expect(await screen.findByText("Credit note CN-7 created")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("credit-note-item-0")).toBeNull());
  });

  it("keeps Save off until an item is added", async () => {
    const page = openCreditNotes();
    const save = await screen.findByTestId("button-create-credit-note");
    expect(save).toBeDisabled();
    await page.user.click(save);
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused note and keeps the cart", async () => {
    const page = openCreditNotes({
      api: (api) => api.post("/api/credit-notes", respond(409, { message: "Item was never sold here" })),
    });
    await chooseWarehouse(page);
    await page.user.click(await screen.findByTestId(`item-${SUGAR.id}`));
    await page.user.click(screen.getByTestId("input-credit-note-account"));
    await page.user.click(await screen.findByRole("option", { name: new RegExp(BANK.bankName) }));
    await page.user.click(screen.getByTestId("button-create-credit-note"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("Item was never sold here")).toBeInTheDocument();
    expect(screen.getByTestId("credit-note-item-0")).toBeInTheDocument();
  });
});

describe("Editing a credit note", () => {
  const SAVED = {
    voucher: {
      id: 64,
      voucherNumber: "CN-64",
      voucherType: "Credit Note",
      voucherDate: "2026-11-25",
      description: "Damaged on arrival",
      totalAmount: "85.00",
      currency: "USD",
    },
    cashAccountId: CASH.id,
    cashAccountType: "ledger",
    items: [
      {
        stockItemId: SUGAR.id,
        stockItemName: SUGAR.name,
        stockItemCode: SUGAR.code,
        locationId: WAREHOUSE.id,
        locationName: WAREHOUSE.name,
        quantity: "2",
        refundRate: "42.50",
        inventoryCost: "40.00",
        uom: "BAG",
      },
    ],
  };

  it("loads the saved lines and sends the update to the note", async () => {
    const page = openVouchers("creditnote", {
      edit: 64,
      api: (api) => {
        api.get("/api/locations", [WAREHOUSE]);
        api.get("/api/stock-items/light", [SUGAR, RICE]);
        api.get("/api/credit-notes/:id", SAVED);
        api.patch("/api/credit-notes/:id", { message: "Credit note CN-64 updated" });
      },
    });
    const row = await screen.findByTestId("credit-note-item-0");
    expect(within(row).getAllByRole("cell")[4]).toHaveTextContent("85");
    expect(screen.getByTestId("input-credit-note-description")).toHaveValue("Damaged on arrival");
    expect(screen.getByTestId("select-note-type")).toBeDisabled();

    await page.user.click(screen.getByTestId("button-create-credit-note"));
    await waitFor(() => expect(page.sent("PATCH", "/api/credit-notes/64")).toHaveLength(1));
    expect(page.sent("PATCH", "/api/credit-notes/64")[0]).toEqual({
      voucherDate: "2026-11-25",
      cashAccountId: CASH.id,
      cashAccountType: "ledger",
      description: "Damaged on arrival",
      currency: "USD",
      items: [
        { stockItemId: SUGAR.id, locationId: WAREHOUSE.id, quantity: "2", refundRate: "42.50", inventoryCost: "40.00" },
      ],
    });
    expect(page.sent("POST", "/api/credit-notes")).toEqual([]);
    expect(await screen.findByText("Credit note CN-64 updated")).toBeInTheDocument();
  });
});
