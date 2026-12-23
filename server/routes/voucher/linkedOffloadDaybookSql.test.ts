import { describe, expect, it } from "vitest";
import { daybookBaseCtes } from "./daybookPaginationRoutesSql";
import { visibleLinkedReceiptJournalSql } from "./linkedOffloadDaybookSql";

describe("linked Daybook journals", () => {
  it("excludes verified reversal pairs even in a voucher-only feed before totals and pagination", () => {
    const query = daybookBaseCtes(["v.company_id = $1", visibleLinkedReceiptJournalSql], ["FALSE"], "$4");
    expect(query).toContain(visibleLinkedReceiptJournalSql);
    expect(query.indexOf(visibleLinkedReceiptJournalSql)).toBeLessThan(query.indexOf("combined AS"));
    expect(query).toContain("a.event_key = 'ic-linked-receipt-reversed:' || r.id");
    expect(query).toContain("r.destination_company_id = $1");
    expect(query).toContain("journals.original IS NOT NULL AND journals.reversal IS NOT NULL");
  });

  it("identifies automatic PO journals by company and posting source, independent of narration", () => {
    expect(visibleLinkedReceiptJournalSql).toContain("p.company_id = $1 AND p.voucher_id IS NOT NULL");
    expect(visibleLinkedReceiptJournalSql).toContain("ic-phase3-destination-git");
    expect(visibleLinkedReceiptJournalSql).toContain("v.voucher_type IS DISTINCT FROM 'Journal'");
    expect(visibleLinkedReceiptJournalSql).not.toContain("description");
  });
});
