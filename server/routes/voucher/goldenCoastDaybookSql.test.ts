import { describe, expect, it } from "vitest";
import {
  GC_CHARGE_VIEW_BASE, GC_OFFLOAD_VIEW_BASE,
  gcChargeIdFromView, gcOffloadIdFromView, daybookEntriesUrl,
} from "@shared/goldenCoastDaybookIds";
import { gcDaybookCtes, gcDocumentPredicates, gcOffloadSourcesSql } from "./goldenCoastDaybookSql";

describe("Golden Coast Daybook projections", () => {
  it("routes display IDs without aliasing a real voucher or linked receipt", () => {
    expect(gcOffloadIdFromView(-GC_OFFLOAD_VIEW_BASE - 1)).toBe(1);
    expect(gcOffloadIdFromView(-31)).toBeNull();
    expect(gcChargeIdFromView(123)).toBeNull();
    expect(gcChargeIdFromView(GC_CHARGE_VIEW_BASE + 9)).toBe(9);
    expect(gcOffloadIdFromView(-GC_CHARGE_VIEW_BASE - 9)).toBeNull();
    expect(daybookEntriesUrl(GC_CHARGE_VIEW_BASE + 9)).toBe(`/api/offloads/-${GC_CHARGE_VIEW_BASE + 9}`);
    expect(daybookEntriesUrl(123)).toBe("/api/vouchers/123/view-entries");
  });
  it("filters projected amounts and types, preserving authorized source predicates", () => {
    const result = gcDocumentPredicates([
      "v.company_id = $1", "v.deleted_at IS NULL", "v.voucher_type = $4",
      "v.total_amount::numeric >= $5", "v.voucher_number ILIKE $6 OR v.description ILIKE $6",
      "EXISTS (SELECT 1 FROM voucher_entries e WHERE e.voucher_id = v.id)",
    ]);
    expect(result).toContain("v.company_id = $1 AND v.deleted_at IS NULL");
    expect(result).toContain("doc.voucher_type = $4");
    expect(result).toContain("doc.amount::numeric >= $5");
    expect(result).toContain("doc.number ILIKE $6 OR doc.description ILIKE $6");
    expect(result).toContain("e.voucher_id = v.id");
    expect(gcDocumentPredicates(["v.voucher_type = 'Offload'"])).toBe("doc.voucher_type = 'Offload'");
  });
  it("only projects supported posted sources and never writes accounting or inventory", () => {
    expect(gcOffloadSourcesSql).toContain("charges.total = so.total_landed_cost_usd");
    expect(gcOffloadSourcesSql).toContain("ve.company_id = so.company_id");
    expect(gcOffloadSourcesSql).toContain("sp_offload_reversals");
    const query = gcDaybookCtes(["v.company_id = $1"], "$4");
    expect(query).toContain("AND NOT $4::boolean");
    expect(query).toContain("'Payment'");
    expect(query).toContain("'Offload'");
    expect(query).toContain("s.total_final_cost_usd");
    expect(query).toContain("oc.amount_usd");
    expect(query).not.toMatch(/\b(?:INSERT INTO|UPDATE|DELETE FROM)\b/i);
  });
});
