import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkedReceiptCorrectionControls } from "@/pages/LinkedReceiptCorrectionControls";
import type { OffloadDetailData } from "@/pages/offload-detail/OffloadDetailChargeRow";

const { apiRequest, toast } = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ optional: true }) })),
  toast: vi.fn(),
}));
vi.mock("@/lib/queryClient", async (original) => ({
  ...(await original<typeof import("@/lib/queryClient")>()), apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
afterEach(() => vi.clearAllMocks());

function show(overrides: Partial<OffloadDetailData> = {}) {
  const client = new QueryClient();
  const offload = {
    id: -2, offloadedAt: "2026-12-09", linkedReceiptLifecycleVersion: 5,
    linkedReceiptHoldAvailable: true, linkedReceiptPeriodic: true,
    optional: false, ...overrides,
  } as OffloadDetailData;
  render(<QueryClientProvider client={client}>
    <LinkedReceiptCorrectionControls offload={offload} />
  </QueryClientProvider>);
}

describe("linked offload controls", () => {
  it.each([
    ["Suspend", "suspend", {}],
    ["Restore", "restore", { optional: true, linkedReceiptHold: true, linkedReceiptStockSuspended: true }],
    ["Complete stock suspension", "suspend", { optional: true, linkedReceiptHold: true }],
  ] as const)("%s sends one version-bound command without opening a dialog", async (name, action, overrides) => {
    show(overrides);
    const button = screen.getByRole("button", { name, exact: true });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(apiRequest).toHaveBeenCalledExactlyOnceWith("POST", "/api/offloads/-2/toggle-optional", {
      linkedReceipt: { action, expectedVersion: 5, expectedPostingDate: "2026-12-09",
        reason: expect.stringMatching(/from offload page$/) },
    });
  });

  it("keeps a date form and sends nothing until a new date is submitted", () => {
    show({ linkedReceiptLifecycleVersion: 6, linkedReceiptHold: true });
    fireEvent.click(screen.getByRole("button", { name: "Edit Offload Date" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("New offload date")).toHaveProperty("value", "2026-12-09");
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
