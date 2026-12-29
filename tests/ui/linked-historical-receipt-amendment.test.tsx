import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { LinkedHistoricalReceiptAmendment } from "../../client/src/pages/offload-detail/LinkedHistoricalReceiptAmendment";
import type { OffloadDetailData } from "../../client/src/pages/offload-detail/OffloadDetailChargeRow";
import { renderPage, type HarnessRole, type RenderedPage } from "./pageHarness";

const offload = {
  id: -48,
  linkedTradeId: 269,
  linkedTradeVersion: 3,
  containerNumber: "INV-012014",
  linkedReceiptHistoricalAmendmentAvailable: true,
} as OffloadDetailData;
const review = {
  tradeId: 269,
  receiptId: 48,
  tradeVersion: 3,
  originalPostingDate: "2026-12-28",
  reviewFingerprint: "a".repeat(64),
  accountingMode: "periodic",
  partial: { rows: [{ reference: "REF123", quantity: "5" }] },
  plan: { landedBefore: "2317.05", landedAfter: "1790.05" },
  amendmentReview: { inventoryDelta: "8.63", cogsDelta: "25.96", retireCount: 6 },
};
const TRADE = "/api/intercompany-container-trading/linked-trades/269";
const PREVIEW = `${TRADE}/partial-return-replay-preview`;
const APPLY = `${TRADE}/partial-return-replay-apply`;
const REASON = "Approved original invoice correction";
const button = () => screen.queryByTestId("button-review-historical-amendment");

/** Opens the control; each preview read answers with the next fingerprint, then repeats the last. */
function open(role: HarnessRole, fingerprints = [review.reviewFingerprint], receipt = offload) {
  let reads = 0;
  return renderPage(<LinkedHistoricalReceiptAmendment offload={receipt} />, {
    role,
    confirmHost: true,
    api: (api) => {
      api.get(PREVIEW, () => ({
        ...review,
        reviewFingerprint: fingerprints[Math.min(reads++, fingerprints.length - 1)],
      }));
      api.post(APPLY, {});
    },
  });
}

/** Starts the review and gives the reason; the confirmation dialog is then on screen. */
async function giveReason(page: RenderedPage) {
  await page.user.click(screen.getByTestId("button-review-historical-amendment"));
  const prompt = await screen.findByTestId("dialog-prompt-text");
  await page.user.type(within(prompt).getByTestId("input-prompt-text"), REASON);
  await page.user.click(within(prompt).getByRole("button", { name: "Confirm" }));
  return screen.findByTestId("dialog-confirm-action");
}
async function confirmContainer(page: RenderedPage, dialog: HTMLElement) {
  const apply = within(dialog).getByRole("button", { name: "Confirm original-date correction" });
  expect(apply).toHaveProperty("disabled", true);
  await page.user.type(within(dialog).getByRole("textbox"), "INV-012014");
  await page.user.click(apply);
}

describe("private historical receipt amendment UI", () => {
  it("hides the control unless exact backend capability and privileged role are present", () => {
    const admin = open("Admin");
    expect(button()).toBeNull();
    admin.unmount();
    const unavailable = open("Owner", undefined, { ...offload, linkedReceiptHistoricalAmendmentAvailable: false });
    expect(button()).toBeNull();
    unavailable.unmount();
    open("Owner");
    expect(button()).not.toBeNull();
  });

  it("requires original invoice confirmation and sends only a freshly reviewed fingerprint", async () => {
    const page = open("Owner");
    const dialog = await giveReason(page);
    expect(within(dialog).getByTestId("confirm-action-details").textContent).toContain("REF123");
    expect(page.writes()).toEqual([]);
    await confirmContainer(page, dialog);
    await waitFor(() => expect(page.sent("POST", APPLY)).toHaveLength(1));
    expect(page.sent("POST", APPLY)[0]).toEqual({
      receiptId: 48,
      expectedVersion: 3,
      reviewFingerprint: "a".repeat(64),
      reason: REASON,
      confirmed: true,
    });
    expect(page.api.callsTo("GET", PREVIEW)).toHaveLength(2);
    expect(await screen.findByText("Original receipt corrected and reconciled")).toBeTruthy();
  });

  it("refuses a changed fingerprint without a POST", async () => {
    const page = open("Owner", [review.reviewFingerprint, "b".repeat(64)]);
    await confirmContainer(page, await giveReason(page));
    expect(await screen.findByText(/Correction could not be confirmed/)).toBeTruthy();
    expect(page.api.callsTo("GET", PREVIEW)).toHaveLength(2);
    expect(page.writes()).toEqual([]);
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    const page = open("Owner");
    const dialog = await giveReason(page);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(button()).toHaveProperty("disabled", false));
    expect(page.api.callsTo("GET", PREVIEW)).toHaveLength(1);
    expect(page.writes()).toEqual([]);
  });
});
