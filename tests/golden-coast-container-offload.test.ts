/**
 * Golden Coast Phase 8 container funding and offload over HTTP: every foreign
 * key is checked against the selected company, funding posts one balanced
 * Stock OTW + reserve voucher and replays by client request id, an offload
 * needs a funded container from the same company, writes Phase 8 FIFO lots
 * that a Golden Coast sale then consumes, and closes the container. Posting
 * markers are cleared after every test (tests/voucherRequestIdentityTestBridge.mjs),
 * so the funded flow runs inside one test.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { closeTestServer } from "./setup";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE,
  clearLots,
  goldenCoastPhase5SaleUrl,
  setupGoldenCoastPhase5Fixture,
  teardownGoldenCoastPhase5Fixture,
  voucherEntriesFor,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastFixture";
import { GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE } from "../server/services/accounting/golden-coast-container-offload/parseGoldenCoastContainerInput";

const TEST_PREFIX = "gcphase8flow";
const CONTAINERS = "/api/sp/golden-coast/phase8/containers";
const OFFLOAD = "/api/sp/golden-coast/phase8/offload";
let fixture: GoldenCoastPhase5Fixture;
let bankId: number;
let supplierId: number;
let foreign: { bankId: number; supplierId: number; locationId: number; stockItemId: number };

async function supplier(companyId: number, suffix: string) {
  const { rows } = await pool.query(
    `INSERT INTO suppliers (company_id, code, legal_name, email, active)
     VALUES ($1, $2::text, $2::text, $3, true) RETURNING id`,
    [companyId, `${TEST_PREFIX}-${suffix}-${companyId}`, `${suffix}@phase8.test`]
  );
  return Number(rows[0].id);
}

async function bank(companyId: number, suffix: string) {
  const { rows } = await pool.query(
    `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, opening_balance, opening_balance_side, active)
     VALUES ($1, $2::text, $2::text, 'Phase 8 Bank', $2::text, '0', 'Dr', true) RETURNING id`,
    [companyId, `${TEST_PREFIX}-${suffix}-${companyId}`]
  );
  return Number(rows[0].id);
}

function fundingBody(overrides: Record<string, unknown> = {}, line: Record<string, unknown> = {}) {
  return {
    clientRequestId: `${TEST_PREFIX}-funding`,
    supplierId,
    supplierName: "Phase 8 Supplier",
    containerNumber: "GCPH8CONT001",
    invoiceNumber: "GCPH8-INV-1",
    invoiceDate: GOLDEN_COAST_PHASE5_SALE_DATE,
    reserveUsd: "80",
    fundingAccount: { kind: "bank", id: bankId },
    lines: [
      {
        articleCode: "GCPH8-ART",
        description: "Phase 8 bales",
        qty: "10",
        unitRateUsd: "50",
        stockItemId: fixture.goldenCoastStockItemId,
        ...line,
      },
    ],
    ...overrides,
  };
}

beforeAll(async () => {
  fixture = await setupGoldenCoastPhase5Fixture(TEST_PREFIX);
  const setup = await fixture.agent.post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`).send({
    confirmation: "CHANGE SP SETUP",
    reason: "Provision Golden Coast",
    idempotencyKey: `${TEST_PREFIX}-setup`,
  });
  expect(setup.status, setup.text).toBe(200);
  await pool.query(`UPDATE locations SET supplier_partner_payable_deduction_per_qty = '0' WHERE id = $1`, [
    fixture.ctx.locationId,
  ]);
  bankId = await bank(fixture.ctx.companyId, "GC");
  supplierId = await supplier(fixture.ctx.companyId, "GC");
  await pool.query(`UPDATE suppliers SET stock_group_id = $1 WHERE id = $2`, [fixture.ctx.stockGroupId, supplierId]);

  const plain = fixture.plainCompanyId;
  const { rows: loc } = await pool.query(
    `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Foreign Yard') RETURNING id`,
    [plain, `${TEST_PREFIX}-L-${plain}`.slice(0, 30)]
  );
  const { rows: item } = await pool.query(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Foreign bale', 'PCS') RETURNING id`,
    [plain, `${TEST_PREFIX}-I-${plain}`.slice(0, 30)]
  );
  foreign = {
    bankId: await bank(plain, "PLAIN"),
    supplierId: await supplier(plain, "PLAIN"),
    locationId: Number(loc[0].id),
    stockItemId: Number(item[0].id),
  };
}, 120_000);

afterAll(async () => {
  const ids = [fixture.ctx.companyId, fixture.plainCompanyId, fixture.hadiCompanyId];
  for (const table of [
    "sp_offload_charges",
    "sp_stock_movements",
    "sp_offloads",
    "sp_prepaid_charges",
    "sp_container_lines",
    "sp_containers",
    "bank_accounts",
  ]) {
    await pool.query(`DELETE FROM ${table} WHERE company_id = ANY($1::int[])`, [ids]).catch(() => undefined);
  }
  await teardownGoldenCoastPhase5Fixture(fixture);
  closeTestServer();
}, 60_000);

describe("Golden Coast Phase 8 container funding and offload", () => {
  it("refuses another company's funding account, supplier and stock item before posting", async () => {
    const cases: Array<[Record<string, unknown>, Record<string, unknown>, string]> = [
      [{ fundingAccount: { kind: "bank", id: foreign.bankId } }, {}, "GC_PHASE8_FUNDING_ACCOUNT_INVALID"],
      [{ supplierId: foreign.supplierId }, {}, "GC_PHASE8_SUPPLIER_INVALID"],
      [{}, { stockItemId: foreign.stockItemId }, "GC_PHASE8_STOCK_ITEM_INVALID"],
    ];
    for (const [overrides, line, code] of cases) {
      const res = await fixture.agent
        .post(CONTAINERS)
        .send(fundingBody({ ...overrides, clientRequestId: `${TEST_PREFIX}-${code}` }, line));
      expect(res.body.code, `${code}: ${res.text}`).toBe(code);
    }
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM sp_containers WHERE company_id = $1`, [
      fixture.ctx.companyId,
    ]);
    expect(rows[0].n).toBe(0);
  });

  it("funds, replays, offloads into Phase 8 FIFO lots that a sale consumes, and closes the container", async () => {
    const funded = await fixture.agent.post(CONTAINERS).send(fundingBody());
    expect(funded.status, funded.text).toBe(200);
    expect(funded.body.replayed).toBe(false);
    const containerId = Number(funded.body.container.id);
    const entries = await voucherEntriesFor(Number(funded.body.posting.voucher.id));
    const debits = entries.reduce((total, entry) => total + Number(entry.debitAmount), 0);
    const credits = entries.reduce((total, entry) => total + Number(entry.creditAmount), 0);
    expect([debits, credits]).toEqual([580, 580]);

    const replay = await fixture.agent.post(CONTAINERS).send(fundingBody());
    expect(replay.status, replay.text).toBe(200);
    expect(replay.body).toMatchObject({ replayed: true, container: { id: containerId } });
    const conflict = await fixture.agent.post(CONTAINERS).send(fundingBody({ reserveUsd: "90" }));
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toMatch(/IDEMPOTENCY_CONFLICT$/);

    // Each offload attempt needs its own request id. Deriving it from the length
    // of the overrides let two different bodies (e.g. {"containerId":12} and
    // {"locationId":345}) share an id whenever their database ids happened to
    // have matching digit counts, which the posting layer then refused as an
    // idempotency conflict instead of the validation error under test.
    let offloadAttempt = 0;
    const offloadBody = (overrides: Record<string, unknown> = {}) => ({
      clientRequestId: `${TEST_PREFIX}-offload-${++offloadAttempt}`,
      containerId,
      locationId: fixture.ctx.locationId,
      offloadDate: GOLDEN_COAST_PHASE5_SALE_DATE,
      charges: [],
      ...overrides,
    });
    const unknown = await fixture.agent.post(OFFLOAD).send(offloadBody({ containerId: containerId + 100000 }));
    expect(unknown.body.code).toBe("GC_PHASE8_CONTAINER_NOT_FOUND");
    // A container row without its Phase 8 funding voucher is not trusted as funded.
    const { rows: bare } = await pool.query(
      `INSERT INTO sp_containers (company_id, supplier_name, invoice_number, invoice_date)
       VALUES ($1, 'Unfunded', 'GCPH8-BARE', $2) RETURNING id`,
      [fixture.ctx.companyId, GOLDEN_COAST_PHASE5_SALE_DATE]
    );
    const unfunded = await fixture.agent.post(OFFLOAD).send(offloadBody({ containerId: Number(bare[0].id) }));
    expect(unfunded.body.code).toBe("GC_PHASE8_CONTAINER_NOT_FUNDED");
    const foreignYard = await fixture.agent.post(OFFLOAD).send(offloadBody({ locationId: foreign.locationId }));
    expect(foreignYard.body.code).toBe("GC_PHASE8_LOCATION_INVALID");

    await clearLots(fixture.ctx.companyId);
    const offload = await fixture.agent.post(OFFLOAD).send(offloadBody());
    expect(offload.status, offload.text).toBe(200);
    const lots = await pool.query(
      `SELECT source_type, qty_in::float AS qty FROM sp_stock_movements WHERE company_id = $1 AND container_id = $2`,
      [fixture.ctx.companyId, containerId]
    );
    expect(lots.rows).toEqual([{ source_type: GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE, qty: 10 }]);
    const { rows: container } = await pool.query(`SELECT status FROM sp_containers WHERE id = $1`, [containerId]);
    expect(container[0].status).toBe("offloaded");

    const again = await fixture.agent
      .post(OFFLOAD)
      .send(offloadBody({ clientRequestId: `${TEST_PREFIX}-offload-again` }));
    // A second offload of the same container is refused (the offload identity is
    // bound to its container) and writes no further lots.
    expect(again.status).toBe(409);
    expect(["GC_PHASE8_CONTAINER_CLOSED", "GC_PHASE8_IDEMPOTENCY_CONFLICT"]).toContain(again.body.code);
    const lotsAfter = await pool.query(`SELECT count(*)::int AS n FROM sp_stock_movements WHERE container_id = $1`, [
      containerId,
    ]);
    expect(lotsAfter.rows[0].n).toBe(1);

    const sale = await fixture.agent.post(goldenCoastPhase5SaleUrl(fixture)).send({
      locationId: fixture.ctx.locationId,
      saleDate: GOLDEN_COAST_PHASE5_SALE_DATE,
      customerName: "Phase 8 buyer",
      clientRequestId: `${TEST_PREFIX}-sale`,
      lines: [{ stockItemId: fixture.goldenCoastStockItemId, qty: "4", unitPriceUsd: "70" }],
    });
    expect(sale.status, sale.text).toBe(200);
    expect(sale.body.cogsUsd).toBe("200.00");
  });
});
