import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LinkedReceiptCorrectionControls } from "@/pages/LinkedReceiptCorrectionControls";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";
import { renderPage } from "./pageHarness";

const TOGGLE = "/api/offloads/-2/toggle-optional";

function show(overrides: Partial<OffloadDetailData> = {}) {
  const offload = {
    id: -2,
    offloadedAt: "2026-12-09",
    linkedReceiptLifecycleVersion: 5,
    linkedReceiptHoldAvailable: true,
    linkedReceiptPeriodic: true,
    optional: false,
    ...overrides,
  } as OffloadDetailData;
  return renderPage(<LinkedReceiptCorrectionControls offload={offload} />, {
    api: (api) => api.post(TOGGLE, { optional: true }),
  });
}

const oneClickCases: Array<[name: string, action: string, overrides: Partial<OffloadDetailData>]> = [
  ["Suspend", "suspend", {}],
  ["Restore", "restore", { optional: true, linkedReceiptHold: true, linkedReceiptStockSuspended: true }],
  ["Complete stock suspension", "suspend", { optional: true, linkedReceiptHold: true }],
];

describe("linked offload controls", () => {
  it.each(oneClickCases)(
    "%s sends one version-bound command without opening a dialog",
    async (name, action, overrides) => {
      const page = show(overrides);
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      fireEvent.click(button);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(await screen.findByText("Linked offload suspended")).toBeTruthy();
      await waitFor(() => expect(page.sent("POST", TOGGLE)).toHaveLength(1));
      expect(page.sent("POST", TOGGLE)).toEqual([
        {
          linkedReceipt: {
            action,
            expectedVersion: 5,
            expectedPostingDate: "2026-12-09",
            reason: expect.stringMatching(/from offload page$/),
          },
        },
      ]);
    }
  );

  it("keeps a date form and sends nothing until a new date is submitted", () => {
    const page = show({ linkedReceiptLifecycleVersion: 6, linkedReceiptHold: true });
    fireEvent.click(screen.getByRole("button", { name: "Edit Offload Date" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("New offload date")).toHaveProperty("value", "2026-12-09");
    expect(screen.queryByLabelText("Reason")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
