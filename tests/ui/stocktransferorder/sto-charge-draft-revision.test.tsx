/** Saving changed quantities as a revision: an order with draft charges, and the description a plain order keeps. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { FakeHandler } from "../fakeApi";
import { respond } from "../pageHarness";
import { EDIT_VOUCHER_ID, EXISTING_TRANSFER, SHOES, SHOP, TRANSFER_ID, YARD } from "./stoFixtures";
import { findToast, openOrder, waitForOrderRows } from "./stoPage";

const draftRevisions = `/api/stock-transfers/${TRANSFER_ID}/draft-revisions`;
const charge = {
  description: "Transport",
  amount: "7.00",
  amountUsd: "7.00",
  currency: "USD",
  fxRateToUsd: "1",
  debitAccountId: 101,
  creditAccountId: 102,
};

interface SavedOrder {
  transfer?: Record<string, unknown>;
  voucher?: Record<string, unknown>;
  reply?: FakeHandler;
}

/** Open a saved order and remove its first line. */
async function openWithoutFirstLine({ transfer, voucher, reply = { revision: { id: 903 } } }: SavedOrder) {
  const page = openOrder({
    edit: true,
    sources: [YARD.id],
    api(api) {
      api.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, {
        optional: true,
        voucherDate: "2026-11-15",
        description: "Charged order",
        ...voucher,
      });
      api.get("/api/stock-transfers", [{ ...EXISTING_TRANSFER, ...transfer }]);
      api.patch(`/api/vouchers/${EDIT_VOUCHER_ID}`, { ok: true });
      api.put(`/api/stock-transfers/${TRANSFER_ID}`, { id: TRANSFER_ID });
      api.post(`/api/stock-transfers/${TRANSFER_ID}/revisions`, { id: 902 });
      api.post(draftRevisions, reply);
    },
  });
  await waitForOrderRows(2);
  await page.user.click(screen.getByTestId("button-remove-order-item-0"));
  await waitForOrderRows(1);
  return page;
}

/** Then confirm "Save as Revision". */
async function saveWithoutFirstLine(order: SavedOrder) {
  const page = await openWithoutFirstLine(order);
  await page.user.click(screen.getByTestId("button-save-as-revision"));
  const dialog = await screen.findByRole("dialog", { name: "Save as Revision" });
  await page.user.click(within(dialog).getByRole("button", { name: "Save Revision" }));
  return page;
}

const chargedDraft = { chargeRevision: 2, chargeLifecycleStatus: "draft", charges: [charge] };

describe("a revision of an order with draft charges", () => {
  it("is saved in one request that names the charges it was made against", async () => {
    const page = await saveWithoutFirstLine({ transfer: chargedDraft });
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: draftRevisions,
        body: {
          voucherId: EDIT_VOUCHER_ID,
          chargeRevision: 2,
          destinationLocationId: SHOP.id,
          voucherDate: "2026-11-15",
          note: null,
          items: [expect.objectContaining({ newQuantity: 0 })],
        },
      },
    ]);
  });

  it("reports a refusal, changes nothing else and stays on the order", async () => {
    const page = await saveWithoutFirstLine({
      transfer: chargedDraft,
      reply: respond(409, { message: "This order changed since it was opened" }),
    });
    expect(await findToast(/This order changed since it was opened/)).toBeInTheDocument();
    expect(page.path()).toBe(`/stock-transfer-order?edit=${EDIT_VOUCHER_ID}`);
    expect(page.writes().map((write) => write.path)).toEqual([draftRevisions]);
  });

  it("is refused before any request when the voucher is no longer optional", async () => {
    const page = await saveWithoutFirstLine({ transfer: chargedDraft, voucher: { optional: false } });
    expect(await findToast(/Restore the saved charges/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("is not offered when the saved charges have no version to check against", async () => {
    await openWithoutFirstLine({ transfer: { ...chargedDraft, chargeRevision: null } });
    expect(screen.getByTestId("button-save-as-revision")).toBeDisabled();
  });
});

describe("the description kept by a revision of a plain order", () => {
  it.each([
    ["the voucher's, when the transfer has no notes", "Voucher description", "Voucher description"],
    ["one naming the item count, when both are empty", "", "Stock Transfer Order - 1 items"],
  ])("is %s", async (_case, description, kept) => {
    const page = await saveWithoutFirstLine({ transfer: { notes: null }, voucher: { description } });
    await waitFor(() => expect(page.path()).toBe("/daybook"));
    expect(page.sent("PATCH", `/api/vouchers/${EDIT_VOUCHER_ID}`)).toEqual([
      { voucherDate: "2026-11-15", description: kept, optional: true },
    ]);
    expect(page.sent("PUT", `/api/stock-transfers/${TRANSFER_ID}`)).toEqual([
      expect.objectContaining({ notes: kept, items: [expect.objectContaining({ stockItemId: SHOES.id })] }),
    ]);
  });
});
