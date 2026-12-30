/** Saving an existing order with draft charges: item changes, charge changes and removing every charge. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import type { FakeApi } from "../fakeApi";
import { respond } from "../pageHarness";
import { EDIT_VOUCHER_ID, EXISTING_TRANSFER, SHIRTS, SHOP, TRANSFER_ID, YARD } from "./stoFixtures";
import { findToast, openOrder, processOrder, waitForOrderRows } from "./stoPage";

const path = "/api/stock-transfer-orders";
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

async function openDraft({ optional = true, api: extra }: { optional?: boolean; api?: (api: FakeApi) => void } = {}) {
  const page = openOrder({
    edit: true,
    sources: [YARD.id],
    api(api) {
      api.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, {
        optional,
        voucherDate: "2026-11-15",
        description: "Charged order",
      });
      api.get("/api/stock-transfers", [
        { ...EXISTING_TRANSFER, chargeRevision: 2, chargeLifecycleStatus: "draft", charges: [charge] },
      ]);
      api.post(path, { status: "cleared", transfer: {} });
      extra?.(api);
    },
  });
  await waitForOrderRows(2);
  const toggle = await screen.findByRole("button", { name: /additional charges \(1\)/i });
  if (toggle.getAttribute("aria-expanded") !== "true") await page.user.click(toggle);
  return page;
}
type Page = Awaited<ReturnType<typeof openDraft>>;

const removeCharge = async (page: Page) => page.user.click(screen.getByRole("button", { name: /remove charge/i }));
const removeFirstLine = async (page: Page) => {
  await page.user.click(screen.getByTestId("button-remove-order-item-0"));
  await waitForOrderRows(1);
};
const cleared = (action: string) => [
  {
    chargeLifecycle: {
      action,
      transferId: TRANSFER_ID,
      expectedRevision: 2,
      clearDraftCharges: true,
      requestId: expect.any(String),
      charges: [],
    },
  },
];

describe("item changes on an order with draft charges", () => {
  it("are offered as a revision when the charges are as saved", async () => {
    const page = await openDraft();
    await removeFirstLine(page);
    await processOrder(page);
    expect(await screen.findByRole("dialog", { name: "Save as Revision" })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("are refused together with charge changes, and nothing is written", async () => {
    const page = await openDraft();
    await removeCharge(page);
    await removeFirstLine(page);
    await processOrder(page);
    expect(await findToast("Save item changes separately")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Save as Revision" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});

describe("saving changed quantities of an order with draft charges", () => {
  async function saveRevision(page: Page, note?: string) {
    await removeFirstLine(page);
    await page.user.click(screen.getByTestId("button-save-as-revision"));
    const dialog = within(await screen.findByRole("dialog", { name: "Save as Revision" }));
    if (note) await page.user.type(dialog.getByLabelText("Note (optional)"), note);
    await page.user.click(dialog.getByRole("button", { name: "Save Revision" }));
  }

  it("records them in one request against the saved charge version, then opens the daybook", async () => {
    const page = await openDraft({ api: (api) => api.post(draftRevisions, { id: 903 }) });
    await saveRevision(page, "  Less shirts ");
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
          note: "Less shirts",
          items: [
            {
              stockItemId: SHIRTS.id,
              stockItemName: "Shirts",
              sourceLocationId: YARD.id,
              sourceLocationName: "Yard",
              originalQuantity: 10,
              delta: -10,
              newQuantity: 0,
            },
          ],
        },
      },
    ]);
  });

  it("stays on the order and shows why when the draft changed meanwhile", async () => {
    const message = "Draft changed. Reload the transfer before revising it.";
    const page = await openDraft({
      api: (api) => api.post(draftRevisions, respond(409, { code: "STOCK_TRANSFER_REVISION_STALE", message })),
    });
    await saveRevision(page);
    expect(await findToast(/Draft changed/)).toBeInTheDocument();
    expect(page.sent("POST", draftRevisions)).toMatchObject([{ note: null }]);
    expect(page.path()).toBe(`/stock-transfer-order?edit=${EDIT_VOUCHER_ID}`);
  });

  it("writes nothing for a draft that is no longer optional", async () => {
    const page = await openDraft({ optional: false });
    await saveRevision(page);
    expect(await findToast(/Restore the saved charges/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("removing every draft charge", () => {
  it("asks first, keeps the order on Cancel, then saves it without charges", async () => {
    const page = await openDraft();
    await removeCharge(page);
    await processOrder(page);
    const prompt = within(await screen.findByRole("alertdialog", { name: "Remove all draft charges?" }));
    expect(prompt.getByText(/Stock and accounts remain unchanged/)).toBeVisible();
    await page.user.click(prompt.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);

    await processOrder(page);
    await page.user.click(await screen.findByRole("button", { name: "Remove and save" }));
    await waitFor(() => expect(page.sent("POST", path)).toEqual(cleared("save-draft")));
  });

  it("warns that a final order moves stock, and finalizes it without charges", async () => {
    const page = await openDraft({ optional: false });
    await removeCharge(page);
    await processOrder(page);
    const prompt = within(await screen.findByRole("alertdialog", { name: "Remove all draft charges?" }));
    expect(prompt.getByText(/finalizes the transfer and moves stock/)).toBeVisible();
    await page.user.click(prompt.getByRole("button", { name: "Remove and finalize" }));
    await waitFor(() => expect(page.sent("POST", path)).toEqual(cleared("finalize")));
  });
});
