/** Voucher, stock adjustment, new item and price drafts: nothing is written until confirmed, then exactly what is shown. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type {
  PriceUpdateDraft,
  StockAdjustmentDraft,
  StockItemDraft,
  VoucherDraft,
} from "@/components/chat-widget/chatWidgetTypes";
import { respond } from "../pageHarness";
import { chatWithReply } from "./chatPage";

const number = expect.stringMatching(/^AI-\d+$/);

describe("Voucher draft", () => {
  const POST = "/api/vouchers/with-entries";
  const LOG = "/api/chatbot/log-action";
  const voucherDraft: VoucherDraft = {
    type: "Payment",
    date: "2026-12-01",
    description: "Rent",
    entries: [
      { accountId: 1, accountName: "Rent expense", debit: 100, credit: 0, balanceBefore: 2500 },
      { accountId: 2, accountName: "Cash", debit: 0, credit: 100 },
    ],
  };
  const confirm = () => screen.getByTestId("button-confirm-voucher");

  it("posts the corrected voucher, logs the confirmation and reports it", async () => {
    const { page, posted, messages } = await chatWithReply(
      { voucherDraft },
      { api: (api) => api.post(POST, respond(201, { id: 77 })).post(LOG, { success: true }) }
    );
    const card = within(await screen.findByTestId("voucher-confirm-card"));
    expect(card.getByText("Create Payment Voucher?")).toBeInTheDocument();
    expect(card.getByText("2,500")).toBeInTheDocument();
    await page.user.clear(card.getByLabelText("Date"));
    await page.user.type(card.getByLabelText("Date"), "2026-12-03");
    await page.user.type(card.getByLabelText("Description"), " December");
    await page.user.clear(card.getByTestId("input-debit-0"));
    await page.user.type(card.getByTestId("input-debit-0"), "120.5");
    expect(confirm()).toBeDisabled();
    expect(card.getByText(/must be balanced/)).toBeInTheDocument();
    await page.user.clear(card.getByTestId("input-credit-1"));
    await page.user.type(card.getByTestId("input-credit-1"), "120.5");
    await page.user.click(confirm());
    await waitFor(() => expect(posted()).toHaveLength(2));
    expect(posted()[0]).toEqual({
      method: "POST",
      path: POST,
      body: {
        voucher: {
          voucherNumber: number,
          voucherType: "Payment",
          voucherDate: "2026-12-03",
          description: "Rent December",
          optional: false,
        },
        entries: [
          { ledgerAccountId: 1, debitAmount: "120.5", creditAmount: "0", narration: "Rent December" },
          { ledgerAccountId: 2, debitAmount: "0", creditAmount: "120.5", narration: "Rent December" },
        ],
      },
    });
    expect(posted()[1].body).toMatchObject({ actionType: "voucher", createdRecordId: 77, status: "confirmed" });
    await waitFor(() => expect(messages()[1]).toBe("Voucher created: Payment of $120.5 on 2026-12-03"));
    expect(screen.queryByTestId("voucher-confirm-card")).not.toBeInTheDocument();
  });

  it("sends nothing when dismissed", async () => {
    const { page, posted } = await chatWithReply({ voucherDraft });
    await screen.findByTestId("voucher-confirm-card");
    await page.user.click(screen.getByTestId("button-dismiss-voucher"));
    expect(screen.queryByTestId("voucher-confirm-card")).not.toBeInTheDocument();
    expect(posted()).toEqual([]);
  });

  it("keeps the draft when the server refuses it, and still reports success when only the log fails", async () => {
    let answer = respond(400, { message: "Period is closed" });
    const { page, messages } = await chatWithReply(
      { voucherDraft },
      { api: (api) => api.post(POST, () => answer).post(LOG, respond(500, { message: "x" })) }
    );
    await screen.findByTestId("voucher-confirm-card");
    await page.user.click(confirm());
    await waitFor(() => expect(messages()[1]).toBe("Voucher creation failed: Period is closed"));
    await screen.findByTestId("voucher-confirm-card");
    answer = respond(201, {});
    await page.user.click(confirm());
    await waitFor(() => expect(messages()[2]).toBe("Voucher created: Payment of $100 on 2026-12-01"));
  });
});

describe("Stock adjustment draft", () => {
  const POST = "/api/stock-adjustments";
  const stockAdjustmentDraft: StockAdjustmentDraft = {
    date: "2026-12-01",
    locationId: 3,
    locationName: "Lusaka",
    locationCandidates: [
      { id: 3, name: "Lusaka" },
      { id: 5, name: "Lusaka West" },
    ],
    notes: "Sorting",
    optional: true,
    items: [
      {
        type: "CONSUME",
        stockItemId: 1,
        stockItemName: "Mixed",
        quantity: 4,
        rate: 2.5,
        currentStock: 3,
        projectedStock: -1,
      },
      {
        type: "PRODUCE",
        stockItemId: 2,
        stockItemName: "Jeans",
        quantity: 3,
        rate: 0,
        candidates: [
          { id: 2, name: "Jeans" },
          { id: 9, name: "Jeans B", code: "JB" },
        ],
      },
    ],
  };

  it("posts consumed stock as negative at the chosen location and item", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockAdjustmentDraft },
      { api: (api) => api.post(POST, respond(201, { id: 1 })) }
    );
    const card = within(await screen.findByTestId("stock-adj-confirm-card"));
    expect(card.getByText("Create Mixed Voucher?")).toBeInTheDocument();
    expect(card.getByText(/stock would go negative/)).toBeInTheDocument();
    await page.user.click(card.getByRole("combobox", { name: "Location" }));
    await page.user.click(await screen.findByRole("option", { name: "Lusaka West" }));
    await page.user.click(card.getByRole("combobox", { name: "Item" }));
    await page.user.click(await screen.findByRole("option", { name: "Jeans B (JB)" }));
    await page.user.click(screen.getByTestId("button-confirm-stock-adj"));
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()).toEqual([
      {
        method: "POST",
        path: POST,
        body: {
          voucher: { voucherNumber: number, voucherDate: "2026-12-01", description: "Sorting", optional: true },
          locationId: 5,
          adjustmentType: "Mixed",
          notes: "Sorting",
          items: [
            { stockItemId: 1, quantity: -4, rate: 2.5 },
            { stockItemId: 9, quantity: 3, rate: 0 },
          ],
        },
      },
    ]);
    expect(messages()[1]).toBe("Stock adjustment created: Mixed voucher on 2026-12-01 at Lusaka West");
  });

  it.each([
    ["CONSUME" as const, "Consumption", -4],
    ["PRODUCE" as const, "Production", 4],
  ])("names a %s-only draft %s and describes it when there are no notes", async (type, label, quantity) => {
    const { page, posted } = await chatWithReply(
      {
        stockAdjustmentDraft: {
          date: "2026-12-01",
          locationId: 3,
          locationName: "Lusaka",
          notes: "",
          items: [{ type, stockItemId: 1, stockItemName: "Mixed", quantity: 4, rate: 1 }],
        },
      },
      { api: (api) => api.post(POST, respond(201, { id: 1 })) }
    );
    await screen.findByText(`Create ${label} Voucher?`);
    await page.user.click(screen.getByTestId("button-confirm-stock-adj"));
    await waitFor(() => expect(posted()).toHaveLength(1));
    expect(posted()[0].body).toMatchObject({
      voucher: { description: `${label} voucher`, optional: false },
      adjustmentType: label,
      items: [{ quantity }],
    });
  });

  it("sends nothing when dismissed and reports a refusal with the draft kept", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockAdjustmentDraft },
      { api: (api) => api.post(POST, respond(400, { message: "Negative stock" })) }
    );
    await screen.findByTestId("stock-adj-confirm-card");
    await page.user.click(screen.getByTestId("button-confirm-stock-adj"));
    await waitFor(() => expect(messages()[1]).toBe("Stock adjustment failed: Negative stock"));
    await screen.findByTestId("stock-adj-confirm-card");
    await page.user.click(screen.getByTestId("button-dismiss-stock-adj"));
    expect(screen.queryByTestId("stock-adj-confirm-card")).not.toBeInTheDocument();
    expect(posted()).toHaveLength(1);
  });
});

describe("New stock item draft", () => {
  const POST = "/api/stock-items";
  const stockItemDraft: StockItemDraft = {
    name: "Rope",
    code: "RP",
    uom: "PCS",
    stockGroupId: null,
    stockGroupName: "",
    groupCandidates: [{ id: 6, name: "Hardware" }],
  };

  it("needs a stock group, then creates the item with upper-case code and unit", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockItemDraft },
      { api: (api) => api.post(POST, respond(201, { id: 1 })) }
    );
    await screen.findByTestId("stock-item-confirm-card");
    const create = screen.getByTestId("button-confirm-stock-item");
    expect(create).toBeDisabled();
    expect(screen.getByText(/A stock group is required/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Stock Group" }));
    await page.user.click(await screen.findByRole("option", { name: "Hardware" }));
    await page.user.type(screen.getByLabelText("Item Name"), " 10m");
    await page.user.type(screen.getByLabelText("Code"), "10m");
    await page.user.clear(screen.getByLabelText("UOM"));
    expect(create).toBeDisabled();
    await page.user.type(screen.getByLabelText("UOM"), "roll");
    await page.user.click(create);
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()).toEqual([
      { method: "POST", path: POST, body: { name: "Rope 10m", code: "RP10M", uom: "ROLL", stockGroupId: 6 } },
    ]);
    expect(messages()[1]).toBe('Stock item "Rope 10m" (RP10M) created successfully in group "Hardware".');
  });

  it("goes back to unconfirmable when the group is unset, and sends nothing on cancel", async () => {
    const { page, posted } = await chatWithReply({ stockItemDraft: { ...stockItemDraft, stockGroupId: 6 } });
    await screen.findByTestId("stock-item-confirm-card");
    await page.user.click(screen.getByRole("combobox", { name: "Stock Group" }));
    await page.user.click(await screen.findByRole("option", { name: "— Select group —" }));
    expect(screen.getByTestId("button-confirm-stock-item")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-cancel-stock-item"));
    expect(screen.queryByTestId("stock-item-confirm-card")).not.toBeInTheDocument();
    expect(posted()).toEqual([]);
  });

  it("reports a refused item", async () => {
    const { page, messages } = await chatWithReply(
      { stockItemDraft: { ...stockItemDraft, stockGroupId: 6, stockGroupName: "Hardware", groupCandidates: [] } },
      { api: (api) => api.post(POST, respond(409, { message: "Code already used" })) }
    );
    expect(await screen.findByLabelText("Stock Group")).toHaveValue("Hardware");
    await page.user.click(screen.getByTestId("button-confirm-stock-item"));
    await waitFor(() => expect(messages()[1]).toBe("Failed to create stock item: Code already used"));
  });
});

describe("Price update draft", () => {
  const POST = "/api/stock-items/:id/location-prices";
  const priceUpdateDraft: PriceUpdateDraft = {
    stockItemId: 1,
    stockItemName: "Jeans",
    stockItemCode: "JN",
    locationId: null,
    locationName: "",
    newPrice: 12,
    followerCount: 2,
    itemCandidates: [
      { id: 1, name: "Jeans", code: "JN" },
      { id: 2, name: "Jeans B", code: "JB" },
    ],
    locationCandidates: [],
    allLocations: [{ id: 8, name: "Retail" }],
  };

  it("needs a location and a positive price, then updates the chosen item", async () => {
    const { page, posted, messages } = await chatWithReply(
      { priceUpdateDraft },
      { api: (api) => api.post(POST, { success: true }) }
    );
    await screen.findByTestId("price-update-confirm-card");
    const update = screen.getByTestId("button-confirm-price-update");
    expect(update).toBeDisabled();
    await page.user.click(screen.getByRole("combobox", { name: "Price Group / Location" }));
    await page.user.click(await screen.findByRole("option", { name: "Retail" }));
    expect(screen.getByText(/2 follower locations — price/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Stock Item" }));
    await page.user.click(await screen.findByRole("option", { name: "Jeans B (JB)" }));
    const price = screen.getByLabelText("New Price");
    await page.user.clear(price);
    await page.user.type(price, "0");
    expect(update).toBeDisabled();
    await page.user.clear(price);
    await page.user.type(price, "14.75");
    await page.user.click(update);
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()).toEqual([
      { method: "POST", path: "/api/stock-items/2/location-prices", body: { locationId: 8, sellingPrice: "14.75" } },
    ]);
    expect(messages()[1]).toBe(
      'Price updated: "Jeans B" set to 14.75 for "Retail" (cascaded to 2 follower locations).'
    );
  });

  it("shows a fixed item and location as text, reports a refusal and sends nothing on cancel", async () => {
    const { page, posted, messages } = await chatWithReply(
      {
        priceUpdateDraft: {
          ...priceUpdateDraft,
          locationId: 8,
          locationName: "Retail",
          itemCandidates: [],
          allLocations: [],
        },
      },
      { api: (api) => api.post(POST, respond(403, { message: "Not allowed" })) }
    );
    const card = within(await screen.findByTestId("price-update-confirm-card"));
    expect(card.getByText("(JN)")).toBeInTheDocument();
    expect(card.getByText("Retail")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-confirm-price-update"));
    await waitFor(() => expect(messages()[1]).toBe("Failed to update price: Not allowed"));
    expect(posted()).toHaveLength(1);
  });

  it("can be cancelled", async () => {
    const { page, posted } = await chatWithReply({ priceUpdateDraft });
    await screen.findByTestId("price-update-confirm-card");
    await page.user.click(screen.getByTestId("button-cancel-price-update"));
    expect(screen.queryByTestId("price-update-confirm-card")).not.toBeInTheDocument();
    expect(posted()).toEqual([]);
  });
});
