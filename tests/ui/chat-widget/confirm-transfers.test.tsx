/** Stock transfer drafts: what is posted on confirm, what blocks it, and multi-source batches. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StockTransferDraft } from "@/components/chat-widget/chatWidgetTypes";
import { respond } from "../pageHarness";
import { chatWithReply } from "./chatPage";

const CONFIRM = "/api/chatbot/confirm-stock-transfer";
const draft: StockTransferDraft = {
  date: "2026-12-01",
  sourceLocationId: 3,
  sourceLocationName: "Lusaka",
  destinationLocationId: 4,
  destinationLocationName: "Kolwezi",
  items: [
    { stockItemId: 11, stockItemName: "Jeans", stockItemCode: "JN", quantity: 5, currentStock: 8 },
    {
      stockItemId: 12,
      stockItemName: "Shirts",
      quantity: 2,
      candidates: [
        { id: 12, name: "Shirts" },
        { id: 13, name: "Shirts B", code: "SB" },
      ],
    },
  ],
};
const created = respond(200, { success: true, transferId: 1, voucherId: 7, voucher: { voucherNumber: "ST-7" } });
const card = () => screen.findByTestId("stock-transfer-confirm-card");
const confirm = () => screen.getByTestId("button-confirm-stock-transfer");

describe("One transfer", () => {
  it("posts the edited date, notes, item choice and quantities, then reports back to the chat", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockTransferDraft: draft },
      { api: (api) => api.post(CONFIRM, created) }
    );
    await card();
    await page.user.clear(screen.getByTestId("input-transfer-date"));
    await page.user.type(screen.getByTestId("input-transfer-date"), "2026-12-05");
    await page.user.type(screen.getByTestId("input-transfer-notes"), "urgent");
    await page.user.click(screen.getByRole("combobox", { name: "Item" }));
    await page.user.click(await screen.findByRole("option", { name: "Shirts B (SB)" }));
    await page.user.clear(screen.getByTestId("input-transfer-qty-0"));
    await page.user.type(screen.getByTestId("input-transfer-qty-0"), "7.5");
    await page.user.click(confirm());
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()).toEqual([
      {
        method: "POST",
        path: CONFIRM,
        body: {
          date: "2026-12-05",
          sourceLocationId: 3,
          destinationLocationId: 4,
          notes: "urgent",
          items: [
            { stockItemId: 11, quantity: 7.5 },
            { stockItemId: 13, quantity: 2 },
          ],
          optional: false,
          sessionId: localStorage.getItem("erp_chat_session"),
          prompt: "Transfer stock from Lusaka to Kolwezi",
        },
      },
    ]);
    expect(messages()[1]).toBe(
      'Stock transfer created from "Lusaka" to "Kolwezi" on 2026-12-05. 2 item(s) transferred.'
    );
    await waitFor(() => expect(screen.queryByTestId("stock-transfer-confirm-card")).not.toBeInTheDocument());
  });

  it("sends nothing when dismissed", async () => {
    const { page, posted, messages } = await chatWithReply({ stockTransferDraft: draft });
    await card();
    await page.user.click(screen.getByTestId("button-dismiss-stock-transfer"));
    expect(screen.queryByTestId("stock-transfer-confirm-card")).not.toBeInTheDocument();
    expect(posted()).toEqual([]);
    expect(messages()).toHaveLength(1);
  });

  it("warns above the stock on hand, leaves out zero lines and needs at least one quantity", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockTransferDraft: draft },
      { api: (api) => api.post(CONFIRM, created) }
    );
    await card();
    const first = screen.getByTestId("input-transfer-qty-0");
    const second = screen.getByTestId("input-transfer-qty-1");
    await page.user.clear(first);
    await page.user.type(first, "9");
    expect(screen.getByText(/exceeds available stock/)).toBeInTheDocument();
    await page.user.clear(first);
    await page.user.clear(second);
    expect(confirm()).toBeDisabled();
    expect(screen.getByText(/Add at least one item with a quantity/)).toBeInTheDocument();
    await page.user.type(second, "3");
    await page.user.click(confirm());
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()).toEqual([
      { method: "POST", path: CONFIRM, body: expect.objectContaining({ items: [{ stockItemId: 12, quantity: 3 }] }) },
    ]);
  });

  it.each([
    ["the location is ambiguous", { locationCandidates: [{ id: 3, name: "Lusaka" }] }, /resolve the location choice/],
    ["a location is missing", { sourceLocationId: 0 }, /missing a valid source/],
    ["both ends are the same", { destinationLocationId: 3 }, /missing a valid source/],
  ])("cannot be confirmed while %s", async (_reason, change, message) => {
    await chatWithReply({ stockTransferDraft: { ...draft, ...change } });
    await card();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });

  it("tells the assistant why the server refused", async () => {
    const { page, messages } = await chatWithReply(
      { stockTransferDraft: draft },
      { api: (api) => api.post(CONFIRM, respond(400, { message: "Insufficient stock" })) }
    );
    await card();
    await page.user.click(confirm());
    await waitFor(() => expect(messages()[1]).toBe("Stock transfer failed: Insufficient stock"));
  });
});

describe("AI-suggested transfer", () => {
  const suggestion: StockTransferDraft = {
    ...draft,
    optional: true,
    analysisSummary: "Kolwezi sells faster",
    analysisDateRange: { from: "2026-11-01", to: "2026-11-30" },
    items: [
      {
        ...draft.items[0],
        sourceQty: 8,
        destinationQty: 1,
        sourceSalesQty: 2,
        sourceSalesRate: 0.1,
        destinationSalesQty: 30,
        destinationSalesRate: 1,
        confidence: 0.834,
        previousTransferCount: 2,
        previousTransferQty: 14,
        lastTransferDate: "2026-10-02",
        reason: "Runs out this week",
        otwDetails: [{ containerNumber: "MSKU1", quantity: 12, matchType: "direct", shopName: "Kolwezi" }],
      },
      { stockItemId: 14, stockItemName: "Coats", quantity: 1 },
    ],
  };

  it("explains each line, lets one be removed and creates a transfer that has not moved stock", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockTransferDraft: suggestion },
      { api: (api) => api.post(CONFIRM, created) }
    );
    const box = within(await card());
    expect(box.getByText("Kolwezi sells faster")).toBeInTheDocument();
    expect(box.getByText("2026-11-01 → 2026-11-30")).toBeInTheDocument();
    expect(box.getByText("83%")).toBeInTheDocument();
    expect(box.getByText("OTW: 12 for Kolwezi in MSKU1, ETA unavailable")).toBeInTheDocument();
    expect(box.getByText(/Previous transfers: 2 \(14 units, last 2026-10-02\)/)).toBeInTheDocument();
    expect(box.getByText(/Inventory will not move until approved/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-remove-transfer-item-1"));
    expect(box.queryByText("Coats")).not.toBeInTheDocument();
    await page.user.click(box.getByRole("button", { name: "Create Optional Transfer" }));
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(posted()[0].body).toMatchObject({
      optional: true,
      analysisSummary: "Kolwezi sells faster",
      analysisDateRange: { from: "2026-11-01", to: "2026-11-30" },
      items: [{ stockItemId: 11, quantity: 5 }],
    });
    expect(messages()[1]).toContain("(voucher ST-7). 1 item(s). Inventory has NOT moved");
  });

  it("offers nothing to confirm when no item qualifies", async () => {
    await chatWithReply({ stockTransferDraft: { ...suggestion, items: [] } });
    await card();
    expect(screen.getByText(/No items currently qualify/)).toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });
});

describe("Several source locations at once", () => {
  const second: StockTransferDraft = { ...draft, sourceLocationId: 5, sourceLocationName: "Ndola" };
  const third: StockTransferDraft = { ...draft, sourceLocationId: 6, sourceLocationName: "Kitwe" };
  const cards = () => screen.queryAllByTestId("stock-transfer-confirm-card");

  it("removes only the confirmed draft and keeps the others for review", async () => {
    const { page, posted, messages } = await chatWithReply(
      { stockTransferDrafts: [draft, second, third] },
      { api: (api) => api.post(CONFIRM, created) }
    );
    expect(await screen.findByText(/3 pending transfer drafts/)).toBeInTheDocument();
    await page.user.click(within(cards()[1]).getByTestId("button-confirm-stock-transfer"));
    await waitFor(() => expect(messages()).toHaveLength(2));
    expect(await screen.findByText(/2 pending transfer drafts/)).toBeInTheDocument();
    expect(cards().map((c) => within(c).queryByText("Ndola"))).toEqual([null, null]);
    expect(posted().map((write) => write.body)).toEqual([expect.objectContaining({ sourceLocationId: 5 })]);
  });

  it("keeps a draft the server refused so it can be corrected", async () => {
    const { page, messages } = await chatWithReply(
      { stockTransferDrafts: [draft, second] },
      { api: (api) => api.post(CONFIRM, respond(400, { message: "Insufficient stock" })) }
    );
    await waitFor(() => expect(cards()).toHaveLength(2));
    await page.user.click(within(cards()[0]).getByTestId("button-confirm-stock-transfer"));
    await waitFor(() => expect(messages()[1]).toBe("Stock transfer failed: Insufficient stock"));
    await waitFor(() => expect(cards()).toHaveLength(2));
  });

  it("dismisses one draft without posting it or losing edits to the next", async () => {
    const { page, posted } = await chatWithReply({ stockTransferDrafts: [draft, second] });
    await waitFor(() => expect(cards()).toHaveLength(2));
    const quantity = within(cards()[1]).getByTestId("input-transfer-qty-0");
    await page.user.clear(quantity);
    await page.user.type(quantity, "4");
    await page.user.click(within(cards()[0]).getByTestId("button-dismiss-stock-transfer"));
    expect(screen.getByText(/1 pending transfer draft —/)).toBeInTheDocument();
    expect(screen.getByTestId("input-transfer-qty-0")).toHaveValue(4);
    await page.user.click(screen.getByTestId("button-dismiss-stock-transfer"));
    expect(cards()).toHaveLength(0);
    expect(posted()).toEqual([]);
  });
});
