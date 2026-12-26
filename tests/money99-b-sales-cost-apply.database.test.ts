/**
 * Historical sales-cost repair on the real schema: an apply or rollback stops
 * without changing a sale when anything differs from what was reviewed.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyHistoricalSalesCostRepair,
  buildHistoricalSalesCostRepairDryRun,
} from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepair";
import {
  HISTORICAL_SALES_COST_PARTIAL_APPLY_MODE,
  applyHistoricalSalesCostPartial,
  previewHistoricalSalesCostPartialApply,
  rollbackHistoricalSalesCostPartial,
} from "../server/services/inventory/historical-sales-cost-partial-apply/historicalSalesCostPartialApply";
import {
  partialApplyConfirmation,
  partialRollbackConfirmation,
} from "../server/services/inventory/historical-sales-cost-partial-apply/historicalSalesCostPartialApplyGuards";
import { HscrFixture } from "./helpers/historicalSalesCostRepairDbFixture";
import { afterStatement } from "./helpers/money99bStock";

const SOLD_AT = "2026-01-05T10:00:00Z";
const CHECKPOINT = "2026-02-01T00:00:00Z";

let fixture: HscrFixture;
let shop = 0;
let item = 0;
let sale = 0;
let close: () => void = () => undefined;

beforeEach(async () => {
  fixture = await HscrFixture.open();
  shop = await fixture.location("Main");
  item = await fixture.item();
  sale = (await fixture.sale(SOLD_AT, shop, item, 2, 99)).salesItemId;
});

afterEach(async () => {
  close();
  close = () => undefined;
  await fixture.close();
});

const q = (sql: string, params: unknown[]) => fixture.client.query(sql, params);

async function cost() {
  const { rows } = await q("SELECT cost_price::text FROM sales_items WHERE id=$1", [sale]);
  return rows[0]?.cost_price;
}

describe("applying a reviewed run", () => {
  let run: { runId: number; auditHash: string };

  beforeEach(async () => {
    await fixture.checkpoint(CHECKPOINT, [{ locationId: shop, stockItemId: item, quantity: 8, rate: 10 }]);
    await fixture.inventory(shop, item, 8, 10);
    close = fixture.routePool();
    run = await buildHistoricalSalesCostRepairDryRun({ createdBy: "tester", companyIds: [fixture.companyId] });
  });

  const apply = () => applyHistoricalSalesCostRepair({ ...run, appliedBy: "tester" });
  const partialInput = async () => {
    const { targetHash } = await previewHistoricalSalesCostPartialApply(run.runId);
    return {
      ...run,
      targetHash,
      mode: HISTORICAL_SALES_COST_PARTIAL_APPLY_MODE,
      confirmation: partialApplyConfirmation(run.runId, run.auditHash, targetHash),
      appliedBy: "tester",
    };
  };
  const rollback = () =>
    rollbackHistoricalSalesCostPartial({
      ...run,
      confirmation: partialRollbackConfirmation(run.runId, run.auditHash),
      rolledBackBy: "tester",
    });
  const stockMoves = () => q("UPDATE inventory SET quantity=quantity-1 WHERE company_id=$1", [fixture.companyId]);

  it.each([
    [
      "it was computed by an older version of the rules",
      "UPDATE historical_sales_cost_repair_runs SET algorithm_version='old' WHERE id=$1",
      /HSCR_ALGORITHM_VERSION_MISMATCH/,
    ],
    [
      "a blocking check was added",
      "UPDATE historical_sales_cost_repair_checks SET status='block' WHERE run_id=$1 AND check_code='LEGACY_OFFLOAD_ENTRY_TIME_PINNED'",
      /HSCR_RUN_HAS_BLOCKERS/,
    ],
    [
      "it names no company",
      "UPDATE historical_sales_cost_repair_runs SET requested_company_ids='{}' WHERE id=$1",
      /HSCR_RUN_SCOPE_EMPTY/,
    ],
    [
      "its evidence belongs to another company",
      "WITH other AS (INSERT INTO companies(code,name) VALUES('M99BOTHER','Other') RETURNING id) UPDATE historical_sales_cost_repair_checks SET company_id=(SELECT id FROM other) WHERE run_id=$1 AND check_code='V2_SOURCE_EVIDENCE_HASH'",
      /HSCR_V2_EVIDENCE_HASH_MISSING/,
    ],
    [
      "a sale no longer has the cost the run started from",
      "UPDATE historical_sales_cost_repair_rows SET original_cost_price=98 WHERE run_id=$1",
      /target sale rows changed after dry run/,
    ],
  ])("changes nothing when %s", async (_, change, refusal) => {
    await q(change, [run.runId]);
    await expect(apply()).rejects.toThrow(refusal);
    expect(await cost()).toBe("99.00");
  });

  it("changes nothing when saving a sale would run a rule nobody reviewed", async () => {
    await fixture.client.query(
      `CREATE FUNCTION pg_temp.money99b() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
       CREATE TRIGGER money99b_side_effect BEFORE UPDATE ON sales_items FOR EACH ROW EXECUTE FUNCTION pg_temp.money99b()`
    );
    await expect(apply()).rejects.toThrow(/unreviewed side-effect trigger\(s\): money99b_side_effect/);
    expect(await cost()).toBe("99.00");
  });

  it("changes nothing when stock moved while the costs were written", async () => {
    const recover = afterStatement(fixture, /UPDATE sales_items si/, stockMoves);
    await expect(apply()).rejects.toThrow("HSCR_INVENTORY_CHANGED_DURING_APPLY");
    recover();
    expect(await cost()).toBe("99.00");

    const input = await partialInput();
    afterStatement(fixture, /UPDATE sales_items si/, stockMoves);
    await expect(applyHistoricalSalesCostPartial(input)).rejects.toThrow("HSCR_INVENTORY_CHANGED_DURING_APPLY");
    expect(await cost()).toBe("99.00");
  });

  it("refuses the proven rows of a run that did not finish or whose sale is gone or changed", async () => {
    const input = await partialInput();
    const refused = async (change: string, params: unknown[], refusal: RegExp) => {
      await fixture.client.query("SAVEPOINT refused");
      await q(change, params);
      await expect(applyHistoricalSalesCostPartial(input)).rejects.toThrow(refusal);
      await fixture.client.query("ROLLBACK TO SAVEPOINT refused");
    };
    await refused(
      "UPDATE historical_sales_cost_repair_runs SET status='building' WHERE id=$1",
      [run.runId],
      /HSCR_PARTIAL_RUN_STATUS_INVALID:building/
    );
    const lateChange = async (sql: string, refusal: RegExp) => {
      await fixture.client.query("SAVEPOINT late");
      const stop = afterStatement(fixture, /FROM pg_trigger/, () => q(sql, [sale]));
      await expect(applyHistoricalSalesCostPartial(input)).rejects.toThrow(refusal);
      stop();
      await fixture.client.query("ROLLBACK TO SAVEPOINT late");
    };
    await lateChange("DELETE FROM sales_items WHERE id=$1", /HSCR_PARTIAL_TARGET_ROWS_MISSING:0\/1/);
    await lateChange(
      "UPDATE sales_items SET cost_price=98 WHERE id=$1",
      new RegExp(`HSCR_PARTIAL_TARGET_ROWS_CHANGED:1:${sale}`)
    );
    expect(await cost()).toBe("99.00");
  });

  it("does not count a sale that changed between the snapshot and the update as repaired", async () => {
    const input = await partialInput();
    afterStatement(fixture, /INSERT INTO historical_sales_cost_repair_apply_log/, () =>
      q("UPDATE sales_items SET cost_price=98 WHERE id=$1", [sale])
    );
    await expect(applyHistoricalSalesCostPartial(input)).rejects.toThrow("HSCR_PARTIAL_UPDATE_COUNT_MISMATCH:0/1");
    expect(await cost()).toBe("99.00");
  });

  it("allows one partial repair at a time", async () => {
    await applyHistoricalSalesCostPartial(await partialInput());
    const { rows } = await q(
      `INSERT INTO historical_sales_cost_repair_runs
       SELECT (jsonb_populate_record(r, jsonb_build_object('id', r.id + 1000000))).*
         FROM historical_sales_cost_repair_runs r WHERE id=$1 RETURNING id`,
      [run.runId]
    );
    const other = Number(rows[0].id);
    const targetHash = "a".repeat(64);
    await expect(
      applyHistoricalSalesCostPartial({
        runId: other,
        auditHash: run.auditHash,
        targetHash,
        mode: HISTORICAL_SALES_COST_PARTIAL_APPLY_MODE,
        confirmation: partialApplyConfirmation(other, run.auditHash, targetHash),
        appliedBy: "tester",
      })
    ).rejects.toThrow(`HSCR_PARTIAL_APPLY_ANOTHER_ACTIVE:${run.runId}`);
  });

  it("restores a partial repair once, and never over a later change", async () => {
    await applyHistoricalSalesCostPartial(await partialInput());
    const refused = async (change: string, id: number, refusal: string) => {
      await fixture.client.query("SAVEPOINT refused");
      await q(change, [id]);
      await expect(rollback()).rejects.toThrow(refusal);
      await fixture.client.query("ROLLBACK TO SAVEPOINT refused");
    };
    await refused(
      "UPDATE historical_sales_cost_repair_apply_log SET rolled_back_at=now() WHERE run_id=$1",
      run.runId,
      "HSCR_PARTIAL_ROLLBACK_SNAPSHOT_INCOMPLETE"
    );
    await refused(
      "UPDATE sales_items SET cost_price=12 WHERE id=$1",
      sale,
      `HSCR_PARTIAL_ROLLBACK_ROWS_CHANGED_SINCE_APPLY:${sale}`
    );
    const stop = afterStatement(fixture, /UPDATE sales_items si/, stockMoves);
    await expect(rollback()).rejects.toThrow("HSCR_INVENTORY_CHANGED_DURING_ROLLBACK");
    stop();
    expect(await cost()).toBe("10.00");

    expect(await rollback()).toMatchObject({ restoredRows: 1, alreadyRolledBack: false });
    expect(await rollback()).toMatchObject({ restoredRows: 1, alreadyRolledBack: true });
    expect(await cost()).toBe("99.00");
  });
});
