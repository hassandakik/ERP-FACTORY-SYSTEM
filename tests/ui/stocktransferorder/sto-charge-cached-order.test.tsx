/** A posted order with charges: the copy an earlier version cached, a full storage, and declined confirmations. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import { stockTransferDraftKey } from "@/pages/stock-transfer-order/utils";
import { EDIT_VOUCHER_ID, EXISTING_TRANSFER, YARD } from "./stoFixtures";
import { openOrder, processOrder, waitForOrderRows } from "./stoPage";

const path = "/api/stock-transfer-orders";
const charge = {
  description: "Transport",
  amount: "7.00",
  amountUsd: "7.00",
  currency: "USD",
  fxRateToUsd: "1",
  debitAccountId: 101,
  creditAccountId: 102,
};
const keyOf = (companyId: number) => defined(stockTransferDraftKey(companyId, EDIT_VOUCHER_ID), "draft key");

async function openPosted({ status = "posted", cached }: { status?: string; cached?: object } = {}) {
  const page = openOrder({
    edit: true,
    sources: [YARD.id],
    api(api) {
      if (cached) localStorage.setItem(keyOf(1), JSON.stringify(cached));
      api.get(`/api/vouchers/${EDIT_VOUCHER_ID}`, { optional: false, voucherDate: "2026-11-15", description: "" });
      api.get("/api/stock-transfers", [
        { ...EXISTING_TRANSFER, chargeRevision: 2, chargeLifecycleStatus: status, charges: [charge] },
      ]);
    },
  });
  await waitForOrderRows(2);
  return page;
}

/** What the screen itself stores for this order, taken while it is switched to Optional. */
async function storedCopy(): Promise<Record<string, unknown>> {
  const page = await openPosted();
  expect(page.session.company.id).toBe(1);
  await page.user.click(screen.getByTestId("switch-optional"));
  await waitFor(() => expect(localStorage.getItem(keyOf(1))).not.toBeNull());
  const copy: Record<string, unknown> = JSON.parse(localStorage.getItem(keyOf(1)) ?? "{}");
  page.unmount();
  return { ...copy, isOptional: false };
}

describe("a posted order with charges", () => {
  it("drops a cached copy that holds no changes", async () => {
    await openPosted({ cached: await storedCopy() });
    await waitFor(() => expect(localStorage.getItem(keyOf(1))).toBeNull());
    expect(screen.queryByTestId("banner-draft-restore")).toBeNull();
  });

  it("keeps a cached copy that differs, for the user to restore", async () => {
    const cached = { ...(await storedCopy()), isOptional: true };
    await openPosted({ cached });
    expect(await screen.findByTestId("banner-draft-restore")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(keyOf(1)) ?? "{}")).toEqual(cached);
  });

  it("says when a change could not be kept on this device", async () => {
    const page = await openPosted();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage is full");
    });
    await page.user.click(screen.getByTestId("switch-optional"));
    expect(await screen.findByText(/draft.*(not|fail)|not saved/i)).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it.each([
    ["posted", "Make this transfer Optional?"],
    ["reversed", "Reopen as Optional?"],
  ])("sends nothing when the question on a %s order is declined", async (status, question) => {
    const page = await openPosted({ status });
    const optional = screen.getByTestId("switch-optional");
    if (optional.getAttribute("aria-checked") !== "true") await page.user.click(optional);
    await processOrder(page);
    const prompt = within(await screen.findByRole("alertdialog", { name: question }));
    await page.user.click(prompt.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(page.sent("POST", path)).toEqual([]);
  });
});
