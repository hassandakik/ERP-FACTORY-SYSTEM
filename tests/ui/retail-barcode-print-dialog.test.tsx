import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RetailLabelPrintDialog } from "@/pages/retail/retailLabels";

const mocks = vi.hoisted(() => ({ request: vi.fn(), print: vi.fn() }));

vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queryClient")>(),
  apiRequest: mocks.request,
}));

vi.mock("@/pages/retail/retailLabelsParts", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/pages/retail/retailLabelsParts")>(),
  useRetailLabelPrinter: () => ({
    print: mocks.print, portal: null, printing: false, ready: false, error: null,
    printPrepared: vi.fn(), cancelPrepared: vi.fn(),
  }),
}));

afterEach(() => {
  window.localStorage.removeItem("retail-label-layout");
  vi.clearAllMocks();
});

const items = Array.from({ length: 26 }, (_, index) => ({
  variantId: index + 1,
  title: "LONG BRAND NAME · FULL PRODUCT DESCRIPTION · " + "LONGCOLOR".repeat(12) + " · XL " + index,
  barcode: String(2000000000000 + index),
  stockQuantity: 2,
  receivedQuantity: 3,
}));

describe("Retail barcode print dialog", () => {
  it("shows only the 58 x 40 format and keeps the print actions outside the scrolling item list", () => {
    window.localStorage.setItem("retail-label-layout", "a4-24");
    render(<RetailLabelPrintDialog open items={items} onOpenChange={vi.fn()} />);
    const dialog = screen.getByTestId("retail-label-dialog");
    const body = screen.getByTestId("retail-label-scroll-body");
    const actions = screen.getByTestId("retail-label-actions");
    expect(screen.getByText("Thermal 58 × 40 mm")).toBeTruthy();
    expect(screen.queryByText("Thermal 50 × 30 mm")).toBeNull();
    expect(screen.queryByText(/A4 sheet/)).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(dialog.classList.contains("overflow-hidden")).toBe(true);
    expect(body.classList.contains("overflow-y-auto")).toBe(true);
    expect(body.contains(actions)).toBe(false);
    expect(actions.contains(screen.getByRole("button", { name: "Print labels (26)" }))).toBe(true);
    expect(screen.getAllByRole("spinbutton", { name: "Copies" })).toHaveLength(26);
    expect(screen.getByText(items[25].title).classList.contains("[overflow-wrap:anywhere]")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One per unit in stock" }));
    expect(screen.getByRole("button", { name: "Print labels (52)" })).toBeTruthy();
  });

  it.each(["standard", "supplier-receipt"] as const)("uses the fixed layout for both the API and printer in %s mode", async (purpose) => {
    window.localStorage.setItem("retail-label-layout", "thermal-50x30");
    const single = items.slice(0, 1);
    const copies = purpose === "standard" ? 1 : 3;
    const labels = [{ variantId: single[0].variantId, barcode: single[0].barcode, copies }];
    mocks.request.mockResolvedValueOnce({ json: async () => ({ labels }) });
    mocks.print.mockResolvedValueOnce(undefined);
    render(<RetailLabelPrintDialog open items={single} purpose={purpose} onOpenChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", {
      name: purpose === "standard" ? "Print labels (1)" : "Print next batch (3)",
    }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("POST", "/api/retail/labels", {
      layout: "thermal-58x40",
      includeBarcodeSvg: true,
      items: [{ variantId: single[0].variantId, copies }],
    }));
    await waitFor(() => expect(mocks.print).toHaveBeenCalledWith(labels, "thermal-58x40", expect.any(Function)));
  });
});
