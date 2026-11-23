import { afterEach, describe, expect, it, vi } from "vitest";
import { openPosReceiptPdf } from "../../client/src/pages/pos/utils/openPosReceiptPdf";

afterEach(() => vi.restoreAllMocks());

describe("POS receipt PDF unification", () => {
  it("opens the authenticated server-rendered receipt in a new tab", () => {
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    expect(openPosReceiptPdf(42)).toBe(true);
    expect(open).toHaveBeenCalledWith("/api/pos/invoice/42/pdf", "_blank", "noopener,noreferrer");
  });

  it("does not open invalid voucher IDs", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    for (const id of [0, -1, NaN, Infinity, 1.5]) {
      expect(openPosReceiptPdf(id)).toBe(false);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it("reports when a popup is blocked", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(openPosReceiptPdf(3)).toBe(false);
  });
});
