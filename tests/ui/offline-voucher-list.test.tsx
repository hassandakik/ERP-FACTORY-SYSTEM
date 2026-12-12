import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OfflineVoucherList } from "../../client/src/pages/OfflineVoucherList";

describe("offline voucher list", () => {
  it("reuses only an exact minimized Daybook capture and stays view-only", () => {
    const html = renderToStaticMarkup(<OfflineVoucherList now={1000} reads={[{ page: "/daybook", label: "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11", body: JSON.stringify([{ voucherDate:"2026-12-11", voucherType:"Sales", locationName:"Till", totalAmount:"25", currency:"USD", optional:false, createdAt:"2026-12-11T08:00:00Z" }]), cachedAt:900, expiresAt:2000, variants:[] } as never]} />);
    expect(html).toContain("Saved Vouchers"); expect(html).toContain("2026-12-11"); expect(html).toContain("25"); expect(html).toContain("Creating, opening, editing, finalizing, importing, or posting vouchers requires a connection");
  });
  it("does not use unrelated or variant snapshots", () => {
    const html = renderToStaticMarkup(<OfflineVoucherList now={1000} reads={[{ page: "/vouchers", label: "/api/vouchers", body:"[]", cachedAt:900, expiresAt:2000, variants:[] } as never]} />);
    expect(html).toContain("No exact saved Daybook period");
  });
});
