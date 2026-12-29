import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LinkedHistoricalReceiptAmendment } from "../../client/src/pages/offload-detail/LinkedHistoricalReceiptAmendment";
import type { OffloadDetailData } from "../../client/src/pages/offload-detail/OffloadDetailChargeRow";

const mocks = vi.hoisted(() => ({
  role: "Owner",
  api: vi.fn(),
  confirm: vi.fn(),
  prompt: vi.fn(),
  invalidate: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("@/contexts/CompanyContext", () => ({ useOptionalCompany: () => ({ selectedCompany: { role: mocks.role } }) }));
vi.mock("@/components/ConfirmHost", () => ({ confirmAction: mocks.confirm, promptText: mocks.prompt }));
vi.mock("@/lib/queryClient", () => ({ apiRequest: mocks.api, queryClient: { invalidateQueries: mocks.invalidate } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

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
const reply = (data: unknown) => Promise.resolve({ json: async () => data });
const click = () => fireEvent.click(screen.getByTestId("button-review-historical-amendment"));
describe("private historical receipt amendment UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.role = "Owner";
    mocks.prompt.mockResolvedValue("Approved original invoice correction");
    mocks.confirm.mockResolvedValue(true);
  });
  it("hides the control unless exact backend capability and privileged role are present", () => {
    mocks.role = "Admin";
    const { rerender } = render(<LinkedHistoricalReceiptAmendment offload={offload} />);
    expect(screen.queryByTestId("button-review-historical-amendment")).toBeNull();
    mocks.role = "Owner";
    rerender(
      <LinkedHistoricalReceiptAmendment offload={{ ...offload, linkedReceiptHistoricalAmendmentAvailable: false }} />
    );
    expect(screen.queryByTestId("button-review-historical-amendment")).toBeNull();
  });
  it("requires original invoice confirmation and sends only a freshly reviewed fingerprint", async () => {
    mocks.api.mockImplementation(() => reply(review));
    render(<LinkedHistoricalReceiptAmendment offload={offload} />);
    click();
    await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(3));
    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        requirePhrase: "INV-012014",
        details: expect.arrayContaining([expect.objectContaining({ value: "REF123" })]),
      })
    );
    expect(mocks.api.mock.calls[2]).toEqual([
      "POST",
      "/api/intercompany-container-trading/linked-trades/269/partial-return-replay-apply",
      {
        receiptId: 48,
        expectedVersion: 3,
        reviewFingerprint: "a".repeat(64),
        reason: "Approved original invoice correction",
        confirmed: true,
      },
    ]);
  });
  it("refuses a changed fingerprint or cancelled confirmation without a POST", async () => {
    mocks.api
      .mockImplementationOnce(() => reply(review))
      .mockImplementationOnce(() => reply({ ...review, reviewFingerprint: "b".repeat(64) }));
    render(<LinkedHistoricalReceiptAmendment offload={offload} />);
    click();
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    expect(mocks.api.mock.calls.every((call) => call[0] === "GET")).toBe(true);
    mocks.api.mockClear();
    mocks.api.mockImplementationOnce(() => reply(review));
    mocks.confirm.mockResolvedValueOnce(false);
    click();
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledTimes(2));
    expect(mocks.api.mock.calls.every((call) => call[0] === "GET")).toBe(true);
  });
});
