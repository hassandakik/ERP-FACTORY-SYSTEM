import { afterEach, describe, expect, it, vi } from "vitest";
import { openPosReceiptPdf } from "../../client/src/pages/pos/utils/openPosReceiptPdf";

afterEach(() => vi.restoreAllMocks());

describe("POS receipt PDF unification", () => {
  it("opens the authenticated server-rendered receipt in a new tab", () => {
    const replace = vi.fn();
    const receipt = { opener: window, location: { replace: (url: string) => replace(url) } };
    const open = vi.spyOn(window, "open").mockReturnValue(receipt as Window);
    expect(openPosReceiptPdf(42)).toBe(true);
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(receipt.opener).toBeNull();
    expect(replace).toHaveBeenCalledWith("/api/pos/invoice/42/pdf");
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
