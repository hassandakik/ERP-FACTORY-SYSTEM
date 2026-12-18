import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OfflineVoucherList } from "../../client/src/pages/OfflineVoucherList";
import type { SavedStockQueryRead } from "../../client/src/pages/stock-query/savedStockQuery";

describe("offline voucher list", () => {
  it("renders only an exact genuine voucher-history capture and stays view-only", () => {
    const label = "/api/offline-reports/voucher-history?startDate=2026-12-11&endDate=2026-12-11";
    const body = {
      basisVersion: "offline-voucher-history-v1",
      companyId: 7,
      complete: true,
      scope: { startDate: "2026-12-11", endDate: "2026-12-11" },
      rows: [
        {
          id: 9,
          voucherNumber: "JV-9",
          voucherDate: "2026-12-11",
          voucherType: "Journal",
          locationName: "Office",
          totalAmount: "25",
          currency: "USD",
          optional: false,
          createdAt: "2026-12-11T08:00:00Z",
        },
      ],
    };
    const html = renderToStaticMarkup(
      <OfflineVoucherList
        now={1000}
        reads={[
          {
            page: "/vouchers",
            label,
            body: JSON.stringify(body),
            cachedAt: 900,
            expiresAt: 2000,
            variants: [],
          } satisfies SavedStockQueryRead,
        ]}
      />
    );
    expect(html).toContain("Saved Vouchers");
    expect(html).toContain("JV-9");
    expect(html).toContain("25");
    expect(html).toContain("Opening, editing, finalizing, importing, posting, and exports require a connection");
  });
  it("does not substitute Daybook or unrelated snapshots", () => {
    const html = renderToStaticMarkup(
      <OfflineVoucherList
        now={1000}
        reads={[
          {
            page: "/daybook",
            label: "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11",
            body: "[]",
            cachedAt: 900,
            expiresAt: 2000,
            variants: [],
          } satisfies SavedStockQueryRead,
        ]}
      />
    );
    expect(html).toContain("No exact saved voucher-history period");
    expect(html).toContain("Daybook rows are not substituted");
  });
});
