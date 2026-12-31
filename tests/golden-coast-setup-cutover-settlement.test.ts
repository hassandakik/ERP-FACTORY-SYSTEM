/**
 * Golden Coast from account setup to the first Fresh Start payment, over HTTP:
 *
 *   1. Setup (Phase 2 roles + Phase 13 intercompany pair) — Admin only, HADI must
 *      be authorized, provisioning is idempotent, repairs accounts in place and
 *      never touches another company.
 *   2. Phase 3 opening cutover — Admin only, gated by the server clock and by the
 *      RUN SP MIGRATION safeguard, refused over historical balances, cash target
 *      validated, posted once with a company-namespaced voucher number.
 *   3. Phase 10 Fresh Start payment — Dr GC Sales Cash / Cr Cash, capped by the
 *      payable, replay detected before the cap, payment target validated.
 *
 * The suites run in order against one fixture: each step needs the previous one.
 * Admin-only access and route registration are pinned by the route and access manifests.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { pool } from "../server/db";
import { closeTestServer } from "./setup";
import { businessDate } from "../server/routes/sp/golden-coast-cutover/spGoldenCoastCutoverRoutes";
import { GOLDEN_COAST_PHASE3_CUTOVER_DATE } from "../server/services/accounting/golden-coast-cutover/goldenCoastCutover";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE,
  clearLots,
  goldenCoastPhase5SaleUrl,
  seedCutoverLot,
  setupGoldenCoastPhase5Fixture,
  teardownGoldenCoastPhase5Fixture,
  voucherEntriesFor,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastFixture";

const TEST_PREFIX = "gcsetupcut";
let fixture: GoldenCoastPhase5Fixture;
let cashAccountId: number;
let idempotency = 0;

const SETUP = "/api/sp/setup/golden-coast";
const PHASE3 = "/api/sp/golden-coast/phase3";
const PHASE10 = "/api/sp/golden-coast/phase10/sales-cash-settlement";

const hadi = () => `?targetCompanyId=${fixture.hadiCompanyId}`;
const setupBody = () => ({
  confirmation: "CHANGE SP SETUP",
  reason: "Provision Golden Coast",
  idempotencyKey: `s-${++idempotency}`,
});
const cutoverBody = (extra: Record<string, unknown> = {}) => ({
  cashAccount: { kind: "ledger", id: cashAccountId },
  stockOtwUsd: "1000",
  stockInHandUsd: "2000",
  containerReserveUsd: "0",
  ...extra,
});
const confirmed = (extra: Record<string, unknown> = {}) => ({
  ...cutoverBody(extra),
  confirmation: "RUN SP MIGRATION",
  reason: "Golden Coast opening cutover",
  idempotencyKey: `c-${++idempotency}`,
});

async function ledger(companyId: number, name: string, type: string, extra: { active?: boolean } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, active)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [companyId, `${TEST_PREFIX}-${name}`.slice(0, 40), name, type, extra.active ?? true]
  );
  return Number(rows[0].id);
}

async function accountsOf(companyId: number) {
  const { rows } = await pool.query(`SELECT id, name, active FROM ledger_accounts WHERE company_id = $1 ORDER BY id`, [
    companyId,
  ]);
  return rows;
}

beforeAll(async () => {
  fixture = await setupGoldenCoastPhase5Fixture(TEST_PREFIX);
  const { rows } = await pool.query(
    `SELECT id FROM ledger_accounts WHERE company_id = $1 AND account_type = 'Cash' AND deleted_at IS NULL ORDER BY id LIMIT 1`,
    [fixture.ctx.companyId]
  );
  cashAccountId = Number(rows[0].id);
  await pool.query(`UPDATE locations SET supplier_partner_payable_deduction_per_qty = '0' WHERE id = $1`, [
    fixture.ctx.locationId,
  ]);
}, 90_000);

afterAll(async () => {
  vi.useRealTimers();
  await teardownGoldenCoastPhase5Fixture(fixture);
  closeTestServer();
}, 60_000);

describe("1. Golden Coast account setup", () => {
  it("reports missing roles and an unauthorized HADI pair before provisioning", async () => {
    const status = await fixture.agent.get(`${SETUP}/status`);
    expect(status.status).toBe(200);
    expect(status.body.isConfigured).toBe(false);
    expect(status.body.missingRoles.length).toBeGreaterThan(0);
    expect(JSON.stringify(status.body)).toMatch(/blockers/);

    const unauthorized = await fixture.agent.post(SETUP).send(setupBody());
    expect(unauthorized.status).toBeGreaterThanOrEqual(400);
    expect(unauthorized.body.code).toBe("GC_PHASE13_HADI_SCOPE_UNAUTHORIZED");
  });

  it("provisions the missing roles once, binds the POS settings and leaves other companies alone", async () => {
    const otherBefore = await accountsOf(fixture.plainCompanyId);
    const first = await fixture.agent.post(`${SETUP}${hadi()}`).send(setupBody());
    expect(first.status, first.text).toBe(200);
    expect(first.body.created.length).toBeGreaterThan(0);
    expect(first.body.settingsChanged).toEqual(
      expect.arrayContaining(["spPosPayableAccountId", "spPosProfitAccountId"])
    );
    expect(first.body.status.isConfigured).toBe(true);

    const second = await fixture.agent.post(`${SETUP}${hadi()}`).send(setupBody());
    expect(second.status, second.text).toBe(200);
    expect(second.body).toMatchObject({ created: [], repaired: [] });
    expect(await accountsOf(fixture.plainCompanyId)).toEqual(otherBefore);

    // The legacy SP setup status still embeds the Golden Coast summary.
    const legacy = await fixture.agent.get("/api/sp/setup/status");
    expect(legacy.body.goldenCoast).toMatchObject({ isConfigured: true });
  });

  it("repairs a drifted intercompany account in place instead of replacing it", async () => {
    const { rows } = await pool.query(
      `SELECT id FROM ledger_accounts WHERE company_id = $1 AND sub_type = 'hadi_sp_intercompany' AND deleted_at IS NULL`,
      [fixture.hadiCompanyId]
    );
    const intercompanyId = Number(rows[0].id);
    await pool.query(`UPDATE ledger_accounts SET active = false WHERE id = $1`, [intercompanyId]);

    const repaired = await fixture.agent.post(`${SETUP}${hadi()}`).send(setupBody());
    expect(repaired.status, repaired.text).toBe(200);
    const after = await pool.query(
      `SELECT id, active FROM ledger_accounts WHERE company_id = $1 AND sub_type = 'hadi_sp_intercompany' AND deleted_at IS NULL`,
      [fixture.hadiCompanyId]
    );
    expect(after.rows).toEqual([{ id: intercompanyId, active: true }]);
  });
});

describe("2. Golden Coast Phase 3 opening cutover", () => {
  it("validates the cash target and previews the Fresh Start contribution split", async () => {
    const inactive = await ledger(fixture.ctx.companyId, "Closed Till", "Cash", { active: false });
    const foreign = await ledger(fixture.hadiCompanyId, "HADI Till", "Bank");
    for (const id of [inactive, foreign]) {
      const refused = await fixture.agent
        .post(`${PHASE3}/preview`)
        .send(cutoverBody({ cashAccount: { kind: "ledger", id } }));
      expect(refused.status, String(id)).toBeGreaterThanOrEqual(400);
    }

    const preview = await fixture.agent
      .post(`${PHASE3}/preview`)
      .send(cutoverBody({ freshStartContributedStockOtwUsd: "400", freshStartContributedStockInHandUsd: "600" }));
    expect(preview.status, preview.text).toBe(200);
    expect(JSON.stringify(preview.body)).toMatch(/Excluded from Hassan funding usage/);
  });

  it("refuses to layer the opening journal over historical balances", async () => {
    const { rows } = await pool.query(
      `SELECT id FROM ledger_accounts WHERE company_id = $1 AND sub_type = 'sp_stock' AND deleted_at IS NULL LIMIT 1`,
      [fixture.ctx.companyId]
    );
    const stockInHand = Number(rows[0].id);
    await pool.query(`UPDATE ledger_accounts SET opening_balance = '50', opening_balance_side = 'Dr' WHERE id = $1`, [
      stockInHand,
    ]);
    try {
      const blocked = await fixture.agent.post(`${PHASE3}/cutover`).send(confirmed());
      expect(blocked.body.code).toBe("GC_PHASE3_CUTOVER_BLOCKED");
      expect(blocked.body.message).toMatch(/opening or ledger balances/);
    } finally {
      await pool.query(`UPDATE ledger_accounts SET opening_balance = '0' WHERE id = $1`, [stockInHand]);
    }
  });

  it("demands the RUN SP MIGRATION confirmation before posting", async () => {
    const unconfirmed = await fixture.agent.post(`${PHASE3}/cutover`).send(cutoverBody());
    expect(unconfirmed.body).toMatchObject({ code: "SP_EXACT_CONFIRMATION_REQUIRED" });
    expect(unconfirmed.body.message).toMatch(/RUN SP MIGRATION/);
  });

  it("posts one balanced, company-namespaced opening voucher and replays it", async () => {
    const posted = await fixture.agent.post(`${PHASE3}/cutover`).send(confirmed());
    expect(posted.status, posted.text).toBe(200);
    expect(posted.body.voucher.voucherNumber).toBe(`GC-CUTOVER-20260901-C${fixture.ctx.companyId}`);
    expect(posted.body.replayed).toBe(false);
    const entries = await voucherEntriesFor(posted.body.voucher.id);
    const sum = (field: "debitAmount" | "creditAmount") =>
      entries.reduce((total, entry) => total + Number(entry[field]), 0);
    expect(sum("debitAmount")).toBeCloseTo(sum("creditAmount"), 2);

    const again = await fixture.agent.post(`${PHASE3}/cutover`).send(confirmed());
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ replayed: true, voucher: { id: posted.body.voucher.id } });
  });
});

describe("3. Golden Coast Phase 10 Fresh Start payment", () => {
  const settle = (amountUsd: string, clientRequestId: string, paymentId = cashAccountId) =>
    fixture.agent.post(PHASE10).send({
      amountUsd,
      settlementDate: "2026-09-06",
      clientRequestId,
      paymentAccount: { kind: "ledger", id: paymentId },
    });

  beforeAll(async () => {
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
      customerName: "Phase 10",
      clientRequestId: `${TEST_PREFIX}-sale`,
      lines: [{ stockItemId: fixture.goldenCoastStockItemId, qty: "10", unitPriceUsd: "60" }],
    });
    expect(sale.status, sale.text).toBe(200);
  });

  it("refuses an inactive or foreign payment account", async () => {
    const inactive = await ledger(fixture.ctx.companyId, "Dormant Bank", "Bank", { active: false });
    const foreign = await ledger(fixture.hadiCompanyId, "HADI Bank 2", "Bank");
    for (const id of [inactive, foreign]) {
      const res = await settle("10.00", `${TEST_PREFIX}-bad-${id}`, id);
      expect(res.body.code, String(id)).toBe("GC_PHASE10_PAYMENT_ACCOUNT_INVALID");
    }
  });

  it("pays from cash against GC Sales Cash, caps at the payable and replays before the cap", async () => {
    const readiness = await fixture.agent.get(`${PHASE10}/readiness`);
    expect(readiness.status, readiness.text).toBe(200);
    const payable = Number(readiness.body.settleableSalesCashUsd);
    expect(payable).toBeGreaterThan(0);

    const tooMuch = await settle((payable + 1).toFixed(2), `${TEST_PREFIX}-over`);
    expect(tooMuch.body.code).toBe("GC_PHASE10_SETTLEMENT_EXCEEDS_BALANCE");

    const paid = await settle(payable.toFixed(2), `${TEST_PREFIX}-all`);
    expect(paid.status, paid.text).toBe(201);
    const entries = await voucherEntriesFor(paid.body.voucher.id);
    expect(entries).toHaveLength(2);
    const gcSalesCash = paid.body.gcSalesCashAccountId;
    expect(Number(entries.find((entry) => entry.ledgerAccountId === gcSalesCash)?.debitAmount)).toBeCloseTo(payable, 2);
    expect(Number(entries.find((entry) => entry.ledgerAccountId === cashAccountId)?.creditAmount)).toBeCloseTo(
      payable,
      2
    );

    // The payable is now spent, yet the identical request replays the stored voucher.
    const replay = await settle(payable.toFixed(2), `${TEST_PREFIX}-all`);
    expect([200, 201]).toContain(replay.status);
    expect(replay.body).toMatchObject({ replayed: true, voucher: { id: paid.body.voucher.id } });

    const changed = await settle("1.00", `${TEST_PREFIX}-all`);
    expect(changed.status).toBe(409);
    expect(changed.body.code).toMatch(/IDEMPOTENCY_CONFLICT$/);
  });
});

describe("4. Golden Coast Phase 3 clock gate", () => {
  // Faking the clock over HTTP would also invalidate the login session, so the
  // gate's input is checked directly: it is the server's UTC day, not a client date.
  it("reads the cutover business date from the server clock, on Beirut time", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-30T20:59:00Z"));
    try {
      expect(businessDate()).toBe("2026-08-30");
      expect(businessDate() < GOLDEN_COAST_PHASE3_CUTOVER_DATE).toBe(true);
      vi.setSystemTime(new Date("2026-08-30T21:00:00Z"));
      expect(businessDate()).toBe("2026-08-31");
    } finally {
      vi.useRealTimers();
    }
  });
});
