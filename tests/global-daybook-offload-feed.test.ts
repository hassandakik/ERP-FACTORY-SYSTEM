import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

// One database mock answers both the feed query (pool) and the linked-offload schema probe (db.execute).
vi.mock("../server/db", () => ({
  pool: { query: vi.fn() },
  db: { execute: vi.fn() },
}));

import { db, pool } from "../server/db";
import { getGlobalDaybookFeed } from "../server/routes/global/globalDaybookFeed";

const query = pool.query as Mock;
const execute = db.execute as Mock;
const linkedOffloadSchema = (present: boolean) => execute.mockResolvedValue({ rows: [{ present }] });

beforeEach(() => {
  query.mockReset();
  linkedOffloadSchema(true);
  query.mockImplementation(async (statement: string) => {
    if (statement.includes("SELECT COUNT(*)::integer AS total")) {
      return { rows: [{ total: 3 }] };
    }
    if (statement.includes("COUNT(DISTINCT")) {
      return {
        rows: [
          {
            companyId: 1,
            companyName: "HADI L'SHI",
            currency: "USD",
            voucherCount: 3,
            totalDebits: "20000",
            totalCredits: "20000",
          },
        ],
      };
    }
    return {
      rows: [
        { id: 101, entryType: "voucher", voucherType: "Payment", totalAmount: "11500" },
        { id: 102, entryType: "voucher", voucherType: "Payment", totalAmount: "8500" },
        { id: -77, entryType: "offload", offloadId: 77, voucherType: "Offload", totalAmount: "51817" },
      ],
    };
  });
});

describe("All Daybook cross-company offload feed", () => {
  it("paginates actual vouchers together with separate offload events", async () => {
    const result = await getGlobalDaybookFeed({
      targetCompanyIds: [1],
      startDate: "2026-10-24",
      endDate: "2026-10-24",
      optional: "active",
      page: 1,
      limit: 50,
    });

    expect(result.total).toBe(3);
    expect(result.totalPages).toBe(1);
    expect(result.vouchers.map((entry: { entryType: string }) => entry.entryType)).toEqual([
      "voucher",
      "voucher",
      "offload",
    ]);
    expect(result.summary[0]).toMatchObject({
      voucherCount: 3,
      totalDebits: "20000",
    });
    expect(query).toHaveBeenCalledTimes(3);
    const statements = query.mock.calls.map(([sql]) => String(sql));
    expect(statements.every((sql) => sql.includes("UNION ALL"))).toBe(true);
    expect(statements.every((sql) => sql.includes("c.company_id = ANY($1::integer[])"))).toBe(true);
    expect(statements[0]).toContain('ORDER BY LOWER("companyName") ASC, "companyId" ASC');
    expect(statements[0]).toContain("WHEN LOWER(TRIM(\"voucherType\")) = 'payment' THEN 0");
    expect(statements[0]).toContain("WHEN LOWER(TRIM(\"voucherType\")) = 'journal' THEN 2");
    expect(statements[0]).toContain("WHEN LOWER(TRIM(\"voucherType\")) = 'offload' THEN 6");
    expect(statements[0]).toMatch(/"voucherDate" DESC, id DESC\s+LIMIT/);
    expect(statements[2]).toContain("j.\"entryType\" = 'voucher'");
    expect(statements[2]).toContain("COUNT(DISTINCT");
  });

  it("groups the exact displayed receipt journal without changing posted summary totals", async () => {
    await getGlobalDaybookFeed({ targetCompanyIds: [17], page: 1, limit: 50 });
    const [page, count, summary] = query.mock.calls.map(([sql]) => String(sql));
    for (const sql of [page, count]) {
      expect(sql).toContain('receipt."receiptJournalId" = candidate.id');
      expect(sql).toContain('receipt."companyId" = candidate."companyId"');
    }
    expect(summary).toContain("FROM combined j");
    expect(summary).not.toContain("FROM display_rows");
  });

  it("applies Offload, date, company and optional filters before the union", async () => {
    await getGlobalDaybookFeed({
      targetCompanyIds: [1, 2],
      voucherType: "Offload",
      currency: "USD",
      optional: "optional",
      search: "MRSU9403981",
      startDate: "2026-10-24",
      endDate: "2026-10-24",
      page: 2,
      limit: 10,
    });
    const [statement, values] = query.mock.calls[0];
    const sql = String(statement);
    expect(sql).toContain("v.deleted_at IS NULL AND");
    expect(sql).toContain("AND FALSE");
    expect(sql).toContain("co.optional = TRUE");
    expect(sql).toContain("co.offloaded_at");
    expect(sql).toContain("c.container_number ILIKE");
    expect(values[0]).toEqual([1, 2]);
    expect(values).toContain("%MRSU9403981%");
    expect(values.slice(-2)).toEqual([10, 10]);
  });

  it("includes linked offload receipts for the authorized destination, with effective dates and no duplicate legacy event", async () => {
    await getGlobalDaybookFeed({
      targetCompanyIds: [4, 5],
      voucherType: "Offload",
      optional: "active",
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      page: 1,
      limit: 50,
    });
    const statements = query.mock.calls.map(([statement]) => String(statement));
    for (const sql of statements) {
      expect(sql).toContain("FROM intercompany_destination_receipts r");
      expect(sql).toContain("r.destination_company_id = ANY($1::integer[])");
      expect(sql).toContain("public.ic_linked_receipt_is_active(r.id)");
      expect(sql).toContain(
        "NOT EXISTS (SELECT 1 FROM container_offloads existing WHERE existing.container_id = c.id)"
      );
      expect(sql).toContain("COALESCE(effective.posting_date, effective.held_posting_date) >= $2::date");
      expect(sql).toContain("COALESCE(effective.posting_date, effective.held_posting_date) <= $3::date");
      expect(sql).toContain('(-r.id)::double precision AS "offloadId"');
      expect(sql).toContain("effective.state = 'active'");
    }
    expect(statements[2]).toContain("j.\"entryType\" = 'voucher'");
  });

  it("selects actual linked purchase vouchers for Import PO and searches by PO number", async () => {
    await getGlobalDaybookFeed({
      targetCompanyIds: [4],
      voucherType: "Import PO",
      search: "PO-123",
      page: 1,
      limit: 50,
    });
    const [statement, values] = query.mock.calls[0];
    const sql = String(statement);
    expect(sql).toContain("po.voucher_id = v.id AND po.company_id = v.company_id AND po.container_id IS NOT NULL");
    expect(sql).toContain("v.voucher_type IN ('Purchase', 'PurchaseOrder')");
    expect(sql).toContain("po_search.po_number ILIKE");
    expect(sql).toContain('AS "isImportedPo"');
    expect(sql).not.toContain("FROM intercompany_destination_receipts r");
    expect(sql).toContain("c.company_id = ANY($1::integer[]) AND FALSE");
    expect(values).toContain("%PO-123%");
    expect(values).not.toContain("Import PO");
  });

  it("falls back to legacy offloads if the linked receipt schema is unavailable", async () => {
    linkedOffloadSchema(false);
    await getGlobalDaybookFeed({ targetCompanyIds: [1], voucherType: "Offload", page: 1, limit: 50 });
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain("FROM container_offloads co");
    expect(sql).not.toContain("FROM intercompany_destination_receipts r");
  });

  it("does not treat non-USD offloads as non-USD vouchers", async () => {
    await getGlobalDaybookFeed({
      targetCompanyIds: [1],
      currency: "CFA",
      page: 1,
      limit: 50,
    });
    expect(String(query.mock.calls[0][0])).toContain("c.company_id = ANY($1::integer[]) AND FALSE");
  });
});
