import { describe, expect, it } from "vitest";
import {
  GC_CHARGE_VIEW_BASE, GC_OFFLOAD_VIEW_BASE,
  gcChargeIdFromView, gcOffloadIdFromView, daybookEntriesUrl,
} from "@shared/goldenCoastDaybookIds";
import { gcCancelledOffloadVoucherIdsSql, gcExplicitChargeCreditSql, gcDaybookCtes, gcDocumentPredicates, gcOffloadSourcesSql } from "./goldenCoastDaybookSql";

import { daybookBaseCtes } from "./daybookPaginationRoutesSql";

describe("Golden Coast Daybook projections", () => {
  it("requires each selected charge account to match its own posted credit", () => {
    const query = gcExplicitChargeCreditSql("s.voucher_id", "s.container_id");
    expect(query).toContain("ve.ledger_account_id IS NOT DISTINCT FROM oc.credit_ledger_account_id");
    expect(query).toContain("ve.bank_account_id IS NOT DISTINCT FROM oc.credit_bank_account_id");
    expect(query).toContain("grouped.offload_id = oc.offload_id");
    expect(query).toContain("ve.credit_amount = (");
    expect(gcOffloadSourcesSql).toContain("charges.assigned_count = charges.charge_count");
    expect(gcOffloadSourcesSql).toContain("charges.assigned_count = 0 AND credit.id IS NOT NULL");
  });
  it("omits only the linked cancellation pair before Daybook paging and totals", () => {
    const cancellation = gcCancelledOffloadVoucherIdsSql;
    expect(cancellation).toContain("so.id = r.offload_id AND so.company_id = r.company_id");
    expect(cancellation).toContain("r.voucher_ids_original = jsonb_build_array(original.id)");
    expect(cancellation).toContain("r.voucher_ids_reversal = jsonb_build_array(reversal.id)");
    expect(cancellation).toContain("original.id AS original_voucher_id, reversal.id AS reversal_voucher_id");
    expect(cancellation).toContain("CAST(original.total_amount AS numeric) = CAST(reversal.total_amount AS numeric)");
    expect(cancellation).toContain("original.deleted_at IS NULL AND reversal.deleted_at IS NULL");
    expect(cancellation).toContain("NOT original.optional AND NOT reversal.optional");
    expect(cancellation).not.toContain("sc.status"); // Reoffloading must not revive an older pair.
    expect(cancellation).not.toMatch(/\b(?:INSERT INTO|UPDATE|DELETE FROM)\b/i);
    const query = daybookBaseCtes(["v.company_id = $1"], ["c.company_id = $1"], "$4");
    expect(query).toContain("gc_cancelled_offload_vouchers AS");
    expect(query).toContain("WHERE cv.company_id = v.company_id AND v.id IN (cv.original_voucher_id, cv.reversal_voucher_id)");
    expect(query.indexOf("gc_cancelled_offload_vouchers cv")).toBeLessThan(query.indexOf("combined AS"));
    expect(query).toContain("UNION ALL SELECT * FROM gc_rows");
  });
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