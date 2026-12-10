import { describe, expect, it } from "vitest";
import { linkedReceiptEffectiveSql } from "../server/services/intercompany/linkedReceiptEffectiveSql";
import { linkedOffloadDaybookCte } from "../server/routes/voucher/linkedOffloadDaybookSql";

// The generated query is also run on a disposable PostgreSQL-engine fixture.
describe("linked receipt read projection contract", () => {
  it("binds lifecycle evidence to original receipt, company, relationship and physical container", () => {
    for (const proof of [
      "a.relationship_id=r.relationship_id", "a.source_company_id=t.source_company_id",
      "a.source_reference=t.physical_container_id::text", "a.payload->>'receiptId'=r.id::text",
      "a.payload->>'destinationCompanyId'=r.destination_company_id::text",
      "a.payload->>'originalPostingDate'=r.posting_date::text",
    ]) expect(linkedReceiptEffectiveSql).toContain(proof);
  });
  it("uses the effective date for both displayed value and date filter and keeps suspended stock out of active Daybook", () => {
    expect(linkedOffloadDaybookCte).toContain("COALESCE(effective.posting_date, effective.held_posting_date) AS sort_date");
    expect(linkedOffloadDaybookCte).toContain("'offloadedAt', COALESCE(effective.posting_date, effective.held_posting_date)");
    expect(linkedOffloadDaybookCte).toContain("(effective.state='active' OR effective.hold)");
    expect(linkedOffloadDaybookCte).toContain("'suspended', effective.state='suspended'");
    expect(linkedOffloadDaybookCte).toContain("r.destination_company_id = $1");
  });
});
