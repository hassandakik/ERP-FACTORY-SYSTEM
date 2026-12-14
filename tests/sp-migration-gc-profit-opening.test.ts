/**
 * POST /api/sp/migration/gc-profit-opening
 * (server/routes/sp-migration/spMigrationSalesRoutes.ts), the GC accumulated
 * profit-share opening journal: Dr GC-PROFCLR / Cr GC-OURPFT + Cr GC-SUPPFT.
 *
 * Pinned: every input refusal (missing target or date, negative or malformed
 * profit, a percentage outside 0-100, a bad manual split or one that does not
 * equal the profit in posted cents), an
 * unknown or non Supplier Partner target and a target without the three GC
 * accounts all answer before anything is written; a percentage split (default
 * 50%) and a manual split post the balanced journal and complete the run; a
 * second post for the same cutoff date is refused with 409 and marks its run
 * failed without a second voucher.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { registerSpMigrationSalesRoutes } from "../server/routes/sp-migration/spMigrationSalesRoutes";
import {
  captureRouteHandlers,
  cleanupSpMigrationPair,
  createSpMigrationPair,
  insertAccount,
  scalar,
  type SpMigrationPair,
} from "./helpers/spMigrationCoverageFixture";

const PREFIX = "spmigcov_gcprofit";
let pair: SpMigrationPair;
const accounts: Record<string, number> = {};
const { call } = captureRouteHandlers((app) => registerSpMigrationSalesRoutes(app));
interface ProfitOpeningBody {
  message: string;
  voucherId: number;
  voucherNumber: string;
  runId: string;
}
const post = async (body: Record<string, unknown>, session?: Record<string, unknown>) => {
  const result = await call("POST /api/sp/migration/gc-profit-opening", { body, ...(session ? { session } : {}) });
  return { status: result.status, body: result.body as ProfitOpeningBody };
};

async function written(): Promise<{ vouchers: number; runs: number }> {
  return {
    vouchers: Number(await scalar(`SELECT COUNT(*) FROM vouchers WHERE company_id = $1`, [pair.targetId])),
    runs: Number(
      await scalar(`SELECT COUNT(*) FROM sp_migration_rehearsal_runs WHERE target_company_id = $1`, [pair.targetId])
    ),
  };
}

async function journal(voucherId: number) {
  const voucher = await pool.query(
    `SELECT voucher_type, description, total_amount::text AS total, source_module, to_char(voucher_date, 'YYYY-MM-DD') AS date
       FROM vouchers WHERE id = $1`,
    [voucherId]
  );
  const lines = await pool.query(
    `SELECT ledger_account_id AS account, debit_amount::text AS debit, credit_amount::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
    [voucherId]
  );
  return { ...voucher.rows[0], lines: lines.rows };
}

async function run(runId: string) {
  const result = await pool.query(
    `SELECT status, rows_created, error_message, notes FROM sp_migration_rehearsal_runs WHERE id = $1`,
    [runId]
  );
  return result.rows[0];
}

beforeAll(async () => {
  pair = await createSpMigrationPair(PREFIX);
  accounts.our = await insertAccount(pair.targetId, "GC-OURPFT", "Equity", "gc_our_profit_share");
  accounts.sup = await insertAccount(pair.targetId, "GC-SUPPFT", "Equity", "gc_supplier_profit_share");
}, 120000);

afterAll(async () => {
  await cleanupSpMigrationPair(PREFIX);
}, 120000);

describe("gc-profit-opening refusals", () => {
  it("refuses missing or malformed inputs before reading the target", async () => {
    const valid = { targetCompanyId: pair.targetId, cutoffDate: "2026-06-30", accumulatedProfit: "1000" };
    const before = await written();
    const cases: [Record<string, unknown>, string][] = [
      [{ ...valid, targetCompanyId: undefined }, "targetCompanyId is required"],
      [{ ...valid, targetCompanyId: "abc" }, "targetCompanyId is required"],
      [{ ...valid, cutoffDate: "" }, "cutoffDate is required"],
      [{ ...valid, accumulatedProfit: undefined }, "accumulatedProfit must be a non-negative number"],
      [{ ...valid, accumulatedProfit: "-5" }, "accumulatedProfit must be a non-negative number"],
      [{ ...valid, ourSplitPct: "half" }, "ourSplitPct must be between 0 and 100"],
      [{ ...valid, ourSplitPct: -1 }, "ourSplitPct must be between 0 and 100"],
      [{ ...valid, ourSplitPct: "100.5" }, "ourSplitPct must be between 0 and 100"],
      // A single manual share is ignored, so the percentage is still checked.
      [{ ...valid, ourSplitPct: 101, ourShareAmount: "400" }, "ourSplitPct must be between 0 and 100"],
      [{ ...valid, ourShareAmount: "x", supplierShareAmount: "600" }, "ourShareAmount must be a non-negative number"],
      [{ ...valid, ourShareAmount: -1, supplierShareAmount: "600" }, "ourShareAmount must be a non-negative number"],
      [
        { ...valid, ourShareAmount: "400", supplierShareAmount: "y" },
        "supplierShareAmount must be a non-negative number",
      ],
      [
        { ...valid, ourShareAmount: "400", supplierShareAmount: -2 },
        "supplierShareAmount must be a non-negative number",
      ],
    ];
    for (const [body, message] of cases) {
      const res = await post(body);
      expect(res, JSON.stringify(body)).toEqual({ status: 400, body: { message } });
    }
    // Checked in posted cents: a cent short, or a split that only adds up before
    // each share is rounded, used to pass and then fail the balance guard as a 500.
    for (const [our, supplier, profit, total, expected] of [
      ["400", "599.98", "1000", "999.98", "1000.00"],
      ["400", "599.99", "1000", "999.99", "1000.00"],
      ["123.455", "376.545", "500", "500.01", "500.00"],
    ]) {
      const res = await post({
        ...valid,
        accumulatedProfit: profit,
        ourShareAmount: our,
        supplierShareAmount: supplier,
      });
      expect(res).toEqual({
        status: 400,
        body: { message: `Our share + supplier share (${total}) must equal accumulated profit (${expected}).` },
      });
    }
    expect(await written()).toEqual(before);
  });

  it("refuses an unknown target, an ERP target and a target missing its GC accounts", async () => {
    const before = await written();
    const body = { cutoffDate: "2026-06-30", accumulatedProfit: 10 };
    expect(await post({ ...body, targetCompanyId: 2147483000 })).toEqual({
      status: 404,
      body: { message: "Target company not found" },
    });
    expect(await post({ ...body, targetCompanyId: pair.sourceId })).toEqual({
      status: 400,
      body: { message: "Target must be a supplier_partner company" },
    });
    // Our and supplier share accounts exist; the clearing account does not yet.
    expect(await post({ ...body, targetCompanyId: pair.targetId })).toEqual({
      status: 400,
      body: {
        message: "GC profit-share accounts not found in target company. Run the account creation step first.",
      },
    });
    expect(await written()).toEqual(before);
  });
});

describe("gc-profit-opening posting", () => {
  beforeAll(async () => {
    accounts.clr = await insertAccount(pair.targetId, "GC-PROFCLR", "Equity", "gc_accumulated_profit_clearing");
  });

  it("splits by percentage, posts the balanced journal and refuses a repeat for the same date", async () => {
    const body = {
      targetCompanyId: String(pair.targetId),
      cutoffDate: "2026-06-30",
      accumulatedProfit: "1000.01",
      ourSplitPct: "30",
      notes: "agreed with supplier",
    };
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      voucherNumber: `GC-PROFIT-OPN-${pair.targetId}-2026-06-30`,
      accumulatedProfit: 1000.01,
      ourShare: 300,
      supplierShare: 700.01,
      ourSplitPct: 30,
    });
    expect(await journal(res.body.voucherId)).toEqual({
      voucher_type: "Journal",
      description:
        "GC accumulated profit-share opening balance as of 2026-06-30 (30% / 70% split) — agreed with supplier",
      total: "1000.01",
      source_module: "SP_MIGRATION",
      date: "2026-06-30",
      lines: [
        { account: accounts.clr, debit: "1000.01", credit: "0.00" },
        { account: accounts.our, debit: "0.00", credit: "300.00" },
        { account: accounts.sup, debit: "0.00", credit: "700.01" },
      ],
    });
    expect(await run(res.body.runId)).toMatchObject({
      status: "completed",
      rows_created: 4,
      notes: `User: spmig-dev | Target: ${pair.targetName}`,
    });
    const tracked = await scalar(`SELECT COUNT(*) FROM sp_migration_run_rows WHERE run_id = $1`, [res.body.runId]);
    expect(Number(tracked)).toBe(4);

    const before = await written();
    const again = await post({ ...body, ourSplitPct: "60" });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ voucherId: res.body.voucherId, voucherNumber: res.body.voucherNumber });
    expect(again.body.message).toMatch(/already been posted/);
    // The refused attempt leaves only its own failed run row.
    expect(await written()).toEqual({ vouchers: before.vouchers, runs: before.runs + 1 });
    const failed = await pool.query(
      `SELECT status, error_message FROM sp_migration_rehearsal_runs
        WHERE target_company_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      [pair.targetId]
    );
    expect(failed.rows[0]).toEqual({ status: "failed", error_message: "Duplicate — already posted" });
  });

  it("defaults to a 50% split when no percentage is given", async () => {
    const res = await post({
      targetCompanyId: pair.targetId,
      cutoffDate: "2026-07-31",
      accumulatedProfit: 99.99,
      ourSplitPct: null,
      ourShareAmount: "",
      supplierShareAmount: null,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ourShare: 50, supplierShare: 49.99, ourSplitPct: 50 });
    const posted = await journal(res.body.voucherId);
    expect(posted.description).toBe("GC accumulated profit-share opening balance as of 2026-07-31 (50% / 50% split)");
  });

  it("posts a manual split as given and records an anonymous user as unknown", async () => {
    const res = await post(
      {
        targetCompanyId: pair.targetId,
        cutoffDate: "2026-08-31",
        accumulatedProfit: "500",
        ourSplitPct: 90,
        ourShareAmount: "123.454",
        supplierShareAmount: "376.546",
      },
      { userId: undefined }
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ourShare: 123.45, supplierShare: 376.55, ourSplitPct: 90 });
    const posted = await journal(res.body.voucherId);
    expect(posted.description).toBe("GC accumulated profit-share opening balance as of 2026-08-31 (manual split)");
    expect(posted.lines.map((line: { credit: string }) => line.credit)).toEqual(["0.00", "123.45", "376.55"]);
    expect((await run(res.body.runId)).notes).toBe(`User: unknown | Target: ${pair.targetName}`);
  });
});
