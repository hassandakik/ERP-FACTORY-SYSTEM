import { describe, expect, it } from "vitest";
import {
  buildProductionDaybookCtes,
  pageProductionMetaSql,
} from "../server/routes/factory/pagination/factoryProductionDaybookProjection";
import {
  productionBaleDateSql,
  productionBaleEligibleSql,
  PRODUCTION_EXCLUDED_STATUSES,
} from "../server/services/factory/productionBaleScope";

describe("factory production source reconciliation", () => {
  it("uses the production date, historical-import fallback and one shared physical-bale eligibility policy", () => {
    expect(productionBaleDateSql("fb")).toBe("COALESCE(fb.stock_entry_date, fb.created_at::date)");
    for (const status of PRODUCTION_EXCLUDED_STATUSES) expect(productionBaleEligibleSql("b")).toContain(status);
    expect(productionBaleEligibleSql("b")).toContain("b.deleted_at IS NULL");
    expect(productionBaleEligibleSql("b")).not.toContain("'SOLD'");
    expect(productionBaleEligibleSql("b")).not.toContain("'DISPATCHED'");
  });

  it("deduplicates historical metadata against live bales before period grouping and values each bale exactly", () => {
    const values: unknown[] = [12];
    const query = buildProductionDaybookCtes({
      companyParam: "$1",
      bind: (value) => "$" + values.push(value),
      startDate: "2026-11-25",
      endDate: "2026-11-26",
      elevatedRole: true,
      ownOnly: false,
    });
    expect(values).toEqual([12, "2026-11-25", "2026-11-26"]);
    expect(query).toContain("DISTINCT ON (b.id)");
    expect(query).toContain("b.company_id = $1");
    expect(query).toContain("f.company_id = $1");
    expect(query).toContain("COALESCE(b.stock_entry_date, b.created_at::date) >= $2::date");
    expect(query).toContain("COALESCE(b.stock_entry_date, b.created_at::date) <= $3::date");
    expect(query).not.toContain("f.tx_date");
    expect(query).toContain("GROUP BY b.company_id, b.production_date, b.event_id, b.created_by");
    expect(pageProductionMetaSql("$1")).toContain("'productionPrice', ROUND(b.price, 2)::text");
    expect(pageProductionMetaSql("$1")).toContain("b.company_id = $1");
    expect(query).toContain("ROUND(SUM(ROUND(b.price, 2)), 2)");
  });

  it("does not expose unlinked production or other authors to a restricted user", () => {
    const values: unknown[] = [12];
    const query = buildProductionDaybookCtes({
      companyParam: "$1",
      bind: (value) => "$" + values.push(value),
      elevatedRole: false,
      ownOnly: false,
      currentUserId: "7",
    });
    expect(values).toEqual([12, "7"]);
    expect(query).toContain("b.event_id IS NOT NULL AND b.created_by = $2");
    expect(query).not.toContain("OR b.created_by IS NULL");
  });
});
