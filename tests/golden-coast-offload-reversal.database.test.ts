/** Undoing a received Golden Coast container, and how its costs read in the daybook. */
import { describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { gcChargeIdFromView, gcOffloadIdFromView } from "../shared/goldenCoastDaybookIds";
import { rowInserter } from "./helpers/insertRow";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE as DAY,
  clearLots,
  goldenCoastPhase5SaleUrl,
  setupGoldenCoastPhase5Fixture,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastFixture";

const OFFLOAD_VIEW = 2147483648;
const CHARGE_VIEW = 4294967296;

type Received = { fixture: GoldenCoastPhase5Fixture; offloadId: number; containerId: number; voucherId: number };

const rows = async <T>(sql: string, params: unknown[]) => (await pool.query(sql, params)).rows as T[];

/** A container of 10 bales at 50 USD, funded with an 80 USD reserve and received with 30 USD of charges. */
function withReceivedContainer(work: (r: Received) => Promise<void>) {
  return withRolledBackPool(async () => {
    const fixture = await setupGoldenCoastPhase5Fixture("gcoffloadrev");
    const { companyId, locationId, stockGroupId } = fixture.ctx;
    const insert = rowInserter(async (sql, params) => Number((await rows<{ id: number }>(sql, params ?? []))[0]?.id));
    const setup = await fixture.agent.post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`).send({
      confirmation: "CHANGE SP SETUP",
      reason: "Provision Golden Coast",
      idempotencyKey: "gcoffloadrev-setup",
    });
    expect(setup.status, setup.text).toBe(200);
    await pool.query("UPDATE locations SET supplier_partner_payable_deduction_per_qty='0' WHERE id=$1", [locationId]);
    const bank = await insert("bank_accounts", {
      company_id: companyId,
      code: "GCREVBANK",
      name: "GC bank",
      bank_name: "Bank",
      account_number: "1",
      opening_balance: 0,
      opening_balance_side: "Dr",
    });
    const supplier = await insert("suppliers", {
      company_id: companyId,
      code: "GCREVSUP",
      legal_name: "GC supplier",
      email: "gcrev@example.test",
      stock_group_id: stockGroupId,
    });
    await clearLots(companyId);
    const funded = await fixture.agent.post("/api/sp/golden-coast/phase8/containers").send({
      clientRequestId: "gcoffloadrev-fund",
      supplierId: supplier,
      supplierName: "GC supplier",
      containerNumber: "GCREV0000001",
      invoiceNumber: "GCREV-1",
      invoiceDate: DAY,
      reserveUsd: "80",
      fundingAccount: { kind: "bank", id: bank },
      lines: [
        {
          articleCode: "GCREV-ART",
          description: "Bales",
          qty: "10",
          unitRateUsd: "50",
          stockItemId: fixture.goldenCoastStockItemId,
        },
      ],
    });
    expect(funded.status, funded.text).toBe(200);
    const containerId = Number(funded.body.container.id);
    const received = await fixture.agent.post("/api/sp/golden-coast/phase8/offload").send({
      clientRequestId: "gcoffloadrev-offload",
      containerId,
      locationId,
      offloadDate: DAY,
      charges: [
        { chargeType: "duty", amountUsd: "20" },
        { chargeType: "other", amountUsd: "10", description: "Cleaning" },
      ],
    });
    expect(received.status, received.text).toBe(200);
    const [offload] = await rows<{ id: number; voucher: number }>(
      "SELECT id,voucher_id_stock AS voucher FROM sp_offloads WHERE company_id=$1 AND container_id=$2",
      [companyId, containerId]
    );
    await work({ fixture, containerId, offloadId: offload.id, voucherId: offload.voucher });
  });
}

const stock = (r: Received) =>
  rows(
    "SELECT quantity::float AS qty,total_value::float AS value FROM inventory WHERE company_id=$1 AND stock_item_id=$2 AND location_id=$3",
    [r.fixture.ctx.companyId, r.fixture.goldenCoastStockItemId, r.fixture.ctx.locationId]
  );

let attempt = 0;
const reverse = (r: Received, body: Record<string, unknown> = {}, offloadId = r.offloadId) =>
  r.fixture.agent
    .post(`/api/sp/offloads/${offloadId}/reverse`)
    .set("Idempotency-Key", `gcoffloadrev-reverse-${++attempt}`)
    .send({ confirmation: "REVERSE SP OFFLOAD", reason: "Wrong container", reversalDate: DAY, ...body });

describe("a received Golden Coast container", () => {
  it("shows its landed cost and each charge as one daybook document", () =>
    withReceivedContainer(async (r) => {
      const agent = r.fixture.agent;
      const view = await agent.get(`/api/offloads/${-(OFFLOAD_VIEW + r.offloadId)}`);
      expect(view.status, view.text).toBe(200);
      expect(view.body).toMatchObject({
        goldenCoastOffload: true,
        containerNumber: "GCREV0000001",
        receiptJournalId: r.voucherId,
        officeCharges: "0",
      });
      const numbers = ["totalBales", "duties", "totalCharges", "additionalCostPerBale", "postedLandedValue"];
      expect(numbers.map((key) => Number(view.body[key]))).toEqual([10, 20, 30, 3, 530]);
      expect(view.body.additionalCharges).toEqual([expect.objectContaining({ chargeType: "Cleaning" })]);
      expect(view.body.items).toHaveLength(1);
      expect([view.body.items[0].quantity, view.body.items[0].rate, view.body.items[0].totalValue].map(Number)).toEqual(
        [10, 53, 530]
      );

      const [duty] = await rows<{ id: number }>(
        "SELECT id FROM sp_offload_charges WHERE offload_id=$1 AND charge_type='duty'",
        [r.offloadId]
      );
      const lines = await agent.get(`/api/offloads/${-(CHARGE_VIEW + duty.id)}`);
      expect(lines.status, lines.text).toBe(200);
      expect(
        lines.body.map((line: Record<string, string>) => [line.debitAmount, line.creditAmount].map(Number))
      ).toEqual([
        [20, 0],
        [0, 20],
      ]);
      const missing = await agent.get(`/api/offloads/${-(CHARGE_VIEW + 2_000_000_000)}`);
      expect([missing.status, missing.body]).toEqual([404, { message: "Golden Coast charge not found" }]);
      const none = await agent.get(`/api/offloads/${-(OFFLOAD_VIEW + 2_000_000_000)}`);
      expect([none.status, none.body]).toEqual([404, { message: "Golden Coast offload not found" }]);
      expect([gcOffloadIdFromView(-5), gcChargeIdFromView(5)]).toEqual([null, null]);
    }));

  it("is undone once: the stock leaves at its received value and the journal is mirrored", () =>
    withReceivedContainer(async (r) => {
      const before = await stock(r);
      const early = await reverse(r, { reversalDate: "2026-01-01" });
      expect([early.status, early.body.message]).toEqual([409, "Reversal date cannot precede the offload."]);
      const unknown = await reverse(r, {}, 2_000_000_000);
      expect([unknown.status, unknown.body.message]).toEqual([404, "Supplier Partner offload not found."]);

      const done = await reverse(r);
      expect(done.status, done.text).toBe(200);
      const [held] = before as { qty: number; value: number }[];
      expect(await stock(r)).toEqual([{ qty: held.qty - 10, value: held.value - 530 }]);
      expect(await rows("SELECT status FROM sp_containers WHERE id=$1", [r.containerId])).toEqual([{ status: "open" }]);
      expect(
        await rows("SELECT qty_remaining::float AS left,source_type FROM sp_stock_movements WHERE offload_id=$1", [
          r.offloadId,
        ])
      ).toEqual([{ left: 0, source_type: "offload_reversed" }]);
      const lines = (voucher: unknown) =>
        rows<{ account: number | null; bank: number | null; dr: number; cr: number }>(
          `SELECT ledger_account_id AS account,bank_account_id AS bank,debit_amount::float AS dr,credit_amount::float AS cr
             FROM voucher_entries WHERE voucher_id=$1 ORDER BY id`,
          [voucher]
        );
      const [mirror] = await rows<{ id: number; day: string }>(
        "SELECT id,voucher_date::text AS day FROM vouchers WHERE voucher_number=$1",
        [`GC-C8-REV-${r.fixture.ctx.companyId}-${r.offloadId}`]
      );
      expect(mirror.day).toBe(DAY);
      const original = await lines(r.voucherId);
      expect(original.length).toBeGreaterThan(1);
      expect(await lines(mirror.id)).toEqual(original.map((line) => ({ ...line, dr: line.cr, cr: line.dr })));

      const again = await reverse(r);
      expect([again.status, again.body.message]).toEqual([409, "This offload has already been reversed."]);
      expect(await lines(r.voucherId)).toEqual(original);
    }));

  it("cannot be undone once a bale was sold or its own journal is gone", () =>
    withReceivedContainer(async (r) => {
      await pool.query("SAVEPOINT untouched");
      await pool.query("UPDATE sp_offloads SET voucher_id_stock=NULL WHERE id=$1", [r.offloadId]);
      const orphan = await reverse(r);
      expect([orphan.status, orphan.body.message]).toEqual([409, "Golden Coast original voucher is missing."]);
      await pool.query("ROLLBACK TO SAVEPOINT untouched");
      const sale = await r.fixture.agent.post(goldenCoastPhase5SaleUrl(r.fixture)).send({
        locationId: r.fixture.ctx.locationId,
        saleDate: DAY,
        customerName: "Buyer",
        clientRequestId: "gcoffloadrev-sale",
        lines: [{ stockItemId: r.fixture.goldenCoastStockItemId, qty: "4", unitPriceUsd: "70" }],
      });
      expect(sale.status, sale.text).toBe(200);
      const sold = await reverse(r);
      expect([sold.status, sold.body.message]).toEqual([
        409,
        expect.stringMatching(/^Stock lot #\d+ has been consumed\. Reverse its Supplier Partner sales/),
      ]);
      expect(await rows("SELECT status FROM sp_containers WHERE id=$1", [r.containerId])).toEqual([
        { status: "offloaded" },
      ]);
    }));
});
