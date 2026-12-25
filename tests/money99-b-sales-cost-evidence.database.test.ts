/** Historical sales-cost repair on the real schema: which database evidence a dry run prices a sale from. */
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dryRunCompany } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairDryRun";
import { HscrFixture } from "./helpers/historicalSalesCostRepairDbFixture";

const SOLD_AT = "2026-01-05T10:00:00Z";
const ADJUSTED_AT = "2026-01-10T10:00:00Z";
const CHECKPOINT = "2026-02-01T00:00:00Z";

let fixture: HscrFixture;
let shop = 0;
let item = 0;

beforeEach(async () => {
  fixture = await HscrFixture.open();
  shop = await fixture.location("Main");
  item = await fixture.item();
  await fixture.sale(SOLD_AT, shop, item, 2, 99);
});

afterEach(() => fixture.close());

const q = (sql: string, params: unknown[]) => fixture.client.query(sql, params);

describe("manual stock adjustments from the audit trail", () => {
  const audit = (location: string, before: string | null, after: string) =>
    q(
      `INSERT INTO audit_log(company_id,user_id,username,table_name,action,record_id,changes,created_at)
       VALUES($1,'1','tester','inventory','update',$2,$3::jsonb,$4)`,
      [
        fixture.companyId,
        item,
        JSON.stringify({
          adjustmentType: { new: "manual" },
          location: { new: location },
          quantity: { old: before, new: after },
        }),
        ADJUSTED_AT,
      ]
    );
  const run = async () => {
    await fixture.checkpoint(CHECKPOINT, [{ locationId: shop, stockItemId: item, quantity: 8, rate: 10 }]);
    const result = await fixture.dryRun();
    return {
      manual: result.checks.filter((check) => check.code.startsWith("LEGACY_MANUAL")).map((check) => check.code),
      costs: result.proposals.map((proposal) => proposal.proposedCostPrice),
    };
  };

  it("are part of the stock history a sale is priced from", async () => {
    await audit("Main", "4", "10");
    await audit("Main", "10", "10");
    expect(await run()).toEqual({ manual: [], costs: ["10.00"] });
  });

  it("block the item when the audit row has no old quantity", async () => {
    await audit("Main", null, "10");
    expect((await run()).manual).toEqual(["LEGACY_MANUAL_ADJUSTMENT_UNRESOLVED"]);
  });

  it("block the item when the named location does not exist", async () => {
    await audit("Closed shop", "4", "10");
    expect((await run()).manual).toEqual(["LEGACY_MANUAL_ADJUSTMENT_LOCATION_AMBIGUOUS"]);
  });
});

describe("recorded valuations", () => {
  it("price an earlier sale from the balance before a direct valuation change", async () => {
    await q(
      `INSERT INTO inventory_valuation_overrides(company_id,location_id,stock_item_id,source_type,before_quantity,
         before_average_rate,before_total_value,after_quantity,after_average_rate,after_total_value,created_at)
       VALUES($1,$2,$3,'location_inventory_update',8,4,32,8,10,80,$4)`,
      [fixture.companyId, shop, item, ADJUSTED_AT]
    );
    await fixture.checkpoint(CHECKPOINT, [{ locationId: shop, stockItemId: item, quantity: 8, rate: 10 }]);
    const { proposals } = await fixture.dryRun();
    expect(proposals.map((proposal) => proposal.proposedCostPrice)).toEqual(["4.00"]);
  });

  it("take a container's stock out at its exact landed value", async () => {
    const offload = await fixture.offload(ADJUSTED_AT, shop, item, 3, 3.33, 10);
    const movementId = await fixture.canonical(ADJUSTED_AT, shop, item, 3, 3.33, "container-offload", String(offload));
    await fixture.checkpoint(CHECKPOINT, [{ locationId: shop, stockItemId: item, quantity: 5, rate: 3.6, value: 18 }]);
    await q("UPDATE phase3_inventory_valuation_cutovers SET movement_cutoff_id=$2 WHERE company_id=$1", [
      fixture.companyId,
      movementId,
    ]);
    const { checks, proposals } = await fixture.dryRun();
    expect(checks.find((check) => check.code === "V2_SOURCE_EVIDENCE_HASH")?.status).toBe("pass");
    expect(proposals.map((proposal) => proposal.proposedCostPrice)).toEqual(["4.00"]);
  });

  it("include the documented production revaluation of company 8", async () => {
    await q("INSERT INTO companies(id,code,name) VALUES(8,$1,'Eighth') ON CONFLICT (id) DO NOTHING", [
      `H${randomUUID().slice(0, 8)}`,
    ]);
    const { checks } = await dryRunCompany(fixture.client, 8, new Date("2027-01-01T00:00:00Z"));
    expect(checks.find((check) => check.code === "WAVE6_VALUATION_RESET_EVIDENCE")).toMatchObject({
      status: "pass",
      actual: "17.000|33.92|576.56",
      expected: "17.000|66.65|1133.05",
    });
  });
});
