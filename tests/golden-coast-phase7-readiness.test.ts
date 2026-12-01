/**
 * GET /api/sp/golden-coast/phase7/sales-cash-transfer/readiness, exercised:
 * the HADI pair comes from the configured parent company, accounts resolve by
 * their canonical roles (one each, right type), cash/bank pickers list only
 * each company's own active Cash/Bank accounts, HADI must be authorized by the
 * tenant boundary, outstanding collections count only Phase 7 collections, and
 * the probe writes nothing. The retired POST and Phase 16 remittance are
 * covered by tests/golden-coast-phase16-hadi-settlement.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { closeTestServer } from "./setup";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE,
  clearLots,
  goldenCoastPhase5SaleUrl,
  seedCutoverLot,
  setupGoldenCoastPhase5Fixture,
  teardownGoldenCoastPhase5Fixture,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastPhase5Fixture";

const TEST_PREFIX = "gcphase7ready";
const URL = "/api/sp/golden-coast/phase7/sales-cash-transfer/readiness";
let fixture: GoldenCoastPhase5Fixture;

const readiness = (authorized = true) =>
  fixture.agent.get(authorized ? `${URL}?targetCompanyId=${fixture.hadiCompanyId}` : URL);

async function account(
  companyId: number,
  name: string,
  type: string,
  extra: { active?: boolean; deleted?: boolean; subType?: string } = {}
) {
  const { rows } = await pool.query(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type, active, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      companyId,
      `${TEST_PREFIX}-${name}`.slice(0, 40),
      name,
      type,
      extra.subType ?? null,
      extra.active ?? true,
      extra.deleted ? new Date() : null,
    ]
  );
  return Number(rows[0].id);
}

async function writeCounts() {
  const { rows } = await pool.query(
    `SELECT (SELECT count(*) FROM vouchers WHERE company_id = ANY($1::int[]))::int AS vouchers,
            (SELECT count(*) FROM accounting_posting_requests WHERE company_id = ANY($1::int[]))::int AS requests`,
    [[fixture.ctx.companyId, fixture.hadiCompanyId]]
  );
  return rows[0];
}

beforeAll(async () => {
  fixture = await setupGoldenCoastPhase5Fixture(TEST_PREFIX);
  await pool.query(`UPDATE locations SET supplier_partner_payable_deduction_per_qty = '0' WHERE id = $1`, [
    fixture.ctx.locationId,
  ]);
}, 90_000);

afterAll(async () => {
  await teardownGoldenCoastPhase5Fixture(fixture);
  closeTestServer();
}, 60_000);

describe("Golden Coast Phase 7 readiness", () => {
  it("pairs with the configured parent, resolves canonical roles and lists each company's own active cash", async () => {
    const inactiveCash = await account(fixture.ctx.companyId, "Old Till", "Cash", { active: false });
    const deletedBank = await account(fixture.ctx.companyId, "Closed Bank", "Bank", { deleted: true });
    const expense = await account(fixture.ctx.companyId, "Petty Expense", "Expense");
    const goldenCoastBank = await account(fixture.ctx.companyId, "GC Bank", "Bank");
    const hadiBank = await account(fixture.hadiCompanyId, "HADI Bank", "Bank");

    const before = await writeCounts();
    const res = await readiness();
    expect(res.status, res.text).toBe(200);
    expect(res.body.pair).toMatchObject({
      goldenCoastCompanyId: fixture.ctx.companyId,
      hadiCompanyId: fixture.hadiCompanyId,
    });
    expect(res.body.accounts.gcSalesCashAccountId).toBe(fixture.saleSideAccountId);
    expect(res.body).toMatchObject({ blockers: [], canTransfer: true });

    const ids = (list: Array<{ id: number }>) => list.map((row) => row.id);
    expect(ids(res.body.goldenCoastCashAccounts)).toContain(goldenCoastBank);
    for (const excluded of [inactiveCash, deletedBank, expense, hadiBank]) {
      expect(ids(res.body.goldenCoastCashAccounts), String(excluded)).not.toContain(excluded);
    }
    expect(ids(res.body.hadiCashAccounts)).toContain(hadiBank);
    expect(ids(res.body.hadiCashAccounts)).not.toContain(goldenCoastBank);
    expect(await writeCounts()).toEqual(before);
  });

  it("needs the tenant boundary to have authorized HADI", async () => {
    const res = await readiness(false);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ accounts: null, canTransfer: false });
    expect(res.body.blockers.join(" ")).toMatch(/not authorized/);
  });

  it("blocks on an ambiguous intercompany role and on an inactive parent company", async () => {
    const duplicate = await account(fixture.hadiCompanyId, "Second GC Intercompany", "Intercompany", {
      subType: "hadi_sp_intercompany",
    });
    try {
      const ambiguous = await readiness();
      expect(ambiguous.body.canTransfer).toBe(false);
      expect(ambiguous.body.blockers.length).toBeGreaterThan(0);
    } finally {
      await pool.query(`DELETE FROM ledger_accounts WHERE id = $1`, [duplicate]);
    }

    await pool.query(`UPDATE companies SET active = false WHERE id = $1`, [fixture.hadiCompanyId]);
    try {
      const inactive = await readiness();
      expect(inactive.body.canTransfer).toBe(false);
      expect(JSON.stringify(inactive.body)).toMatch(/GC_PHASE7_PARENT_COMPANY_INVALID|parent|HADI/i);
    } finally {
      await pool.query(`UPDATE companies SET active = true WHERE id = $1`, [fixture.hadiCompanyId]);
    }
  });

  it("counts only the HADI collections a Golden Coast sale created as outstanding", async () => {
    await clearLots(fixture.ctx.companyId);
    await seedCutoverLot({
      prefix: TEST_PREFIX,
      companyId: fixture.ctx.companyId,
      locationId: fixture.ctx.locationId,
      stockItemId: fixture.goldenCoastStockItemId,
      qty: "100",
      unitCost: "22",
    });
    const before = Number((await readiness()).body.balances.outstandingHadiCollectionsUsd);
    const sale = await fixture.agent.post(goldenCoastPhase5SaleUrl(fixture)).send({
      locationId: fixture.ctx.locationId,
      saleDate: GOLDEN_COAST_PHASE5_SALE_DATE,
      customerName: "Phase 7 readiness",
      clientRequestId: `${TEST_PREFIX}-sale-1`,
      lines: [{ stockItemId: fixture.goldenCoastStockItemId, qty: "10", unitPriceUsd: "60" }],
    });
    expect(sale.status, sale.text).toBe(200);

    // A manual intercompany journal between the pair is not a Phase 7 collection.
    const intercompany = (await readiness()).body.accounts.goldenCoastHadiIntercompanyAccountId;
    const { rows } = await pool.query(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, description, total_amount, currency)
       VALUES ($1, $2, 'Journal', $3, 'manual intercompany', '999', 'USD') RETURNING id`,
      [fixture.ctx.companyId, `${TEST_PREFIX}-MANUAL`, GOLDEN_COAST_PHASE5_SALE_DATE]
    );
    await pool.query(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, '999', '0'), ($1, $3, '0', '999')`,
      [rows[0].id, intercompany, fixture.saleSideAccountId]
    );
    const after = (await readiness()).body.balances;
    expect(Number(after.outstandingHadiCollectionsUsd) - before).toBeCloseTo(600, 2);
  });
});
