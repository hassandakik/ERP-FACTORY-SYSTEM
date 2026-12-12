import { describe, expect, it } from "vitest";
import { buildLinkedPostedAgentDutiesQuery } from "../server/services/intercompany/loadLinkedPostedAgentDuties";

describe("linked posted Agent/Duty query", () => {
  it("compiles a qualified container deletion predicate and retains company and voucher filters", () => {
    const { sql, params } = buildLinkedPostedAgentDutiesQuery(1).toSQL();
    expect(params).toContain(1);
    expect(sql).toContain('"containers"."deleted_at" IS NULL');
    expect(sql).not.toMatch(/\band\s+is null\b/i);
    expect(sql).toContain('"intercompany_destination_receipts"."destination_company_id" =');
    expect(sql).toContain('"vouchers"."optional" =');
    expect(sql).toContain('"vouchers"."reversal_of_voucher_id" is null');
  });
});
