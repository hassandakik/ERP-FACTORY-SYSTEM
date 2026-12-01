/**
 * Golden Coast Phase 11 monthly close over HTTP: the plan is derived from the
 * posted sales of the month (no Phase 3 cutover needed), splits net profit
 * 50/50, needs the FINALIZE SP PROFIT SPLIT safeguard, posts one Journal that
 * leaves Profit Pending Distribution at zero and touches only the equity
 * pair, replays once closed, and freezes the month for developer corrections.
 * The retired client-calculated split answers 409.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { closeTestServer } from "./setup";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE,
  clearLots,
  goldenCoastPhase5SaleUrl,
  seedCutoverLot,
  selectCompany,
  setupGoldenCoastPhase5Fixture,
  teardownGoldenCoastPhase5Fixture,
  voucherEntriesFor,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastPhase5Fixture";

const TEST_PREFIX = "gcphase11close";
const CLOSE = "/api/sp/golden-coast/phase11/profit-splits/monthly-close";
const CORRECTION = "/api/sp/golden-coast/profit-correction";
let fixture: GoldenCoastPhase5Fixture;
let key = 0;

const finalize = (extra: Record<string, unknown> = {}) => ({
  periodMonth: "2026-09",
  clientRequestId: `${TEST_PREFIX}-${++key}`,
  confirmation: "FINALIZE SP PROFIT SPLIT",
  reason: "September profit close",
  idempotencyKey: `${TEST_PREFIX}-key-${key}`,
  ...extra,
});

beforeAll(async () => {
  fixture = await setupGoldenCoastPhase5Fixture(TEST_PREFIX);
  await pool.query(`UPDATE locations SET supplier_partner_payable_deduction_per_qty = '0' WHERE id = $1`, [
    fixture.ctx.locationId,
  ]);
  const setup = await fixture.agent
    .post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`)
    .send({
      confirmation: "CHANGE SP SETUP",
      reason: "Provision Golden Coast",
      idempotencyKey: `${TEST_PREFIX}-setup`,
    });
  expect(setup.status, setup.text).toBe(200);
  await clearLots(fixture.ctx.companyId);
  await seedCutoverLot({
    prefix: TEST_PREFIX,
    companyId: fixture.ctx.companyId,
    locationId: fixture.ctx.locationId,
    stockItemId: fixture.goldenCoastStockItemId,
    qty: "100",
    unitCost: "22",
  });
  const sale = await fixture.agent.post(goldenCoastPhase5SaleUrl(fixture)).send({
    locationId: fixture.ctx.locationId,
    saleDate: GOLDEN_COAST_PHASE5_SALE_DATE,
    customerName: "Phase 11",
    clientRequestId: `${TEST_PREFIX}-sale`,
    lines: [{ stockItemId: fixture.goldenCoastStockItemId, qty: "10", unitPriceUsd: "60" }],
  });
  expect(sale.status, sale.text).toBe(200);
}, 120_000);

afterAll(async () => {
  await teardownGoldenCoastPhase5Fixture(fixture);
  closeTestServer();
}, 60_000);

describe("Golden Coast Phase 11 monthly close", () => {
  // tests/voucherRequestIdentityTestBridge.mjs clears posting markers after every
  // test, and the plan reads Phase 6 revenue through them, so the whole close
  // runs inside the first test.
  it("plans from posted sales, needs the safeguard, posts one equity-only Journal and replays", async () => {
    const readiness = await fixture.agent.get(`${CLOSE}/readiness?periodMonth=2026-09`);
    expect(readiness.status, readiness.text).toBe(200);
    expect(readiness.body).toMatchObject({
      ready: true,
      alreadyClosed: false,
      splitPct: "50.00",
      plan: {
        totalRevenueUsd: "600.00",
        totalCogsUsd: "220.00",
        netProfitLossUsd: "380.00",
        freshStartShareUsd: "190.00",
        hassanShareUsd: "190.00",
      },
    });

    const legacy = await fixture.agent.post("/api/sp/profit-splits").send(finalize());
    expect([legacy.status, legacy.body.code]).toEqual([409, "GC_PHASE11_LEGACY_PROFIT_SPLIT_RETIRED"]);
    const unconfirmed = await fixture.agent.post(CLOSE).send({ periodMonth: "2026-09", clientRequestId: "x-1" });
    expect(unconfirmed.body.code).toBe("SP_EXACT_CONFIRMATION_REQUIRED");
    expect(unconfirmed.body.message).toMatch(/FINALIZE SP PROFIT SPLIT/);

    const closed = await fixture.agent.post(CLOSE).send(finalize());
    expect(closed.status, closed.text).toBeLessThan(300);
    expect(closed.body.voucher.voucherType).toBe("Journal");
    const entries = await voucherEntriesFor(closed.body.voucher.id);
    const { rows } = await pool.query(`SELECT id, sub_type FROM ledger_accounts WHERE id = ANY($1::int[])`, [
      entries.map((entry) => entry.ledgerAccountId),
    ]);
    const subTypes = new Set(rows.map((row) => row.sub_type));
    for (const untouched of ["gc_hassan_savings", "sp_payable", "sp_stock", "sp_goods_otw", "sp_prepaid_expenses"]) {
      expect(subTypes.has(untouched), untouched).toBe(false);
    }
    const debits = entries.reduce((total, entry) => total + Number(entry.debitAmount), 0);
    const credits = entries.reduce((total, entry) => total + Number(entry.creditAmount), 0);
    expect(debits).toBeCloseTo(credits, 2);

    const after = await fixture.agent.get(`${CLOSE}/readiness?periodMonth=2026-09`);
    expect(after.body).toMatchObject({ alreadyClosed: true, journalVerified: true });
    const again = await fixture.agent.post(CLOSE).send(finalize());
    expect(again.status, again.text).toBeLessThan(300);
    expect(again.body.voucher.id).toBe(closed.body.voucher.id);
  });

  it("lets only a Developer correct profit, and not once the month is closed", async () => {
    const correction = () => ({
      periodMonth: "2026-09",
      targetNetProfit: "400",
      confirmation: "ADJUST SP PROFIT",
      reason: "Late correction",
      idempotencyKey: `corr-${++key}`,
    });
    const admin = await fixture.agent.post(CORRECTION).send(correction());
    expect([admin.status, admin.body.code]).toEqual([403, "SP_DEVELOPER_ONLY"]);

    await pool.query(`UPDATE user_company_roles SET role = 'Developer' WHERE user_id = $1 AND company_id = $2`, [
      fixture.ctx.userId,
      fixture.ctx.companyId,
    ]);
    try {
      await selectCompany(fixture, fixture.ctx.companyId);
      const closedMonth = await fixture.agent.post(CORRECTION).send(correction());
      expect(closedMonth.body.code).toBe("GC_PROFIT_PERIOD_CLOSED");
    } finally {
      await pool.query(`UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2`, [
        fixture.ctx.userId,
        fixture.ctx.companyId,
      ]);
      await selectCompany(fixture, fixture.ctx.companyId);
    }
  });
});
