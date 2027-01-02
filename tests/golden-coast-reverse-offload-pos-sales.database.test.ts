/**
 * Reversing a received Golden Coast container holds the till sales of its
 * stock, with their cash settlement in both companies, and the next offload of
 * the container posts them again at the new cost.
 */
import { describe, expect, it } from "vitest";
import { db, pool } from "../server/db";
import { adjustSpInventoryAtomic } from "../server/services/sp/spInventoryIntegrity";
import { rowInserter } from "./helpers/insertRow";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE as DAY,
  clearLots,
  setupGoldenCoastNormalPosFixture,
  type GoldenCoastNormalPosFixture,
} from "./helpers/goldenCoastFixture";

type Sold = {
  fixture: GoldenCoastNormalPosFixture;
  containerId: number;
  offloadId: number;
  saleId: number;
  /** The supplier payable the till credits, an account of its own so the settlement reclassifies it. */
  payableAccountId: number;
};

const SALE = "gcheld-sale";
const rows = async <T>(sql: string, params: unknown[]) => (await pool.query(sql, params)).rows as T[];

const offload = (fixture: GoldenCoastNormalPosFixture, containerId: number, request: string, dutyUsd: string) =>
  fixture.agent.post("/api/sp/golden-coast/phase8/offload").send({
    clientRequestId: request,
    containerId,
    locationId: fixture.ctx.locationId,
    offloadDate: DAY,
    charges: [{ chargeType: "duty", amountUsd: dutyUsd }],
  });

/** Ten bales at 50 USD received with 30 USD of duty (53 each), and four of them sold at the till for 125 each. */
function withSoldContainer(work: (sold: Sold) => Promise<void>) {
  return withRolledBackPool(async () => {
    const fixture = await setupGoldenCoastNormalPosFixture("gcheld");
    const { companyId, locationId, stockGroupId } = fixture.ctx;
    const insert = rowInserter(async (sql, params) => Number((await rows<{ id: number }>(sql, params ?? []))[0]?.id));
    const setup = await fixture.agent.post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`).send({
      confirmation: "CHANGE SP SETUP",
      reason: "Provision Golden Coast",
      idempotencyKey: "gcheld-setup",
    });
    expect(setup.status, setup.text).toBe(200);
    // The till finds its sales account by the code SALES. The fixture's has a prefixed code, and the
    // till's recovery from the failed insert that follows cannot run inside one rolled-back transaction.
    await pool.query("UPDATE ledger_accounts SET code='SALES' WHERE company_id=$1 AND code='gcheld_SALES'", [
      companyId,
    ]);
    // The container's bales are the only stock of the item, so its cost is the offload's.
    await pool.query(
      "UPDATE inventory SET quantity='0',total_value='0',average_rate='0' WHERE company_id=$1 AND stock_item_id=$2",
      [companyId, fixture.goldenCoastStockItemId]
    );
    const bank = await insert("bank_accounts", {
      company_id: companyId,
      code: "GCHELDBANK",
      name: "GC bank",
      bank_name: "Bank",
      account_number: "1",
      opening_balance: 0,
      opening_balance_side: "Dr",
    });
    const supplier = await insert("suppliers", {
      company_id: companyId,
      code: "GCHELDSUP",
      legal_name: "GC supplier",
      email: "gcheld@example.test",
      stock_group_id: stockGroupId,
    });
    const payableAccountId = await insert("ledger_accounts", {
      company_id: companyId,
      code: "GCHELDPAY",
      name: "Supplier cash payable (till)",
      account_type: "Liability",
      opening_balance: 0,
      opening_balance_side: "Cr",
    });
    await pool.query("UPDATE company_settings SET sp_pos_payable_account_id=$1 WHERE company_id=$2", [
      payableAccountId,
      companyId,
    ]);
    await clearLots(companyId);
    const funded = await fixture.agent.post("/api/sp/golden-coast/phase8/containers").send({
      clientRequestId: "gcheld-fund",
      supplierId: supplier,
      supplierName: "GC supplier",
      containerNumber: "GCHELD000001",
      invoiceNumber: "GCHELD-1",
      invoiceDate: DAY,
      reserveUsd: "80",
      fundingAccount: { kind: "bank", id: bank },
      lines: [
        {
          articleCode: "GCHELD-ART",
          description: "Bales",
          qty: "10",
          unitRateUsd: "50",
          stockItemId: fixture.goldenCoastStockItemId,
        },
      ],
    });
    expect(funded.status, funded.text).toBe(200);
    const containerId = Number(funded.body.container.id);
    const received = await offload(fixture, containerId, "gcheld-offload", "30");
    expect(received.status, received.text).toBe(200);
    expect(received.body.restoredSales).toEqual({ restored: 0, stillOptional: 0 });
    const sale = await fixture.agent.post("/api/pos/sales").send({
      locationId,
      voucherDate: DAY,
      paymentAccountType: "ledger",
      paymentAccountId: fixture.ctx.cashAccountId,
      clientSaleId: SALE,
      targetCompanyId: fixture.hadiCompanyId,
      items: [{ stockItemId: fixture.goldenCoastStockItemId, quantity: "4", rate: "125" }],
    });
    expect(sale.status, sale.text).toBe(200);
    const offloadId = Number(received.body.offload.id);
    await work({ fixture, containerId, offloadId, saleId: sale.body.voucher.id, payableAccountId });
  });
}

let attempt = 0;
const reverse = (sold: Sold) =>
  sold.fixture.agent
    .post(`/api/sp/offloads/${sold.offloadId}/reverse`)
    .set("Idempotency-Key", `gcheld-reverse-${++attempt}`)
    .send({ confirmation: "REVERSE SP OFFLOAD", reason: "Wrong charges", reversalDate: DAY });

const stock = async (sold: Sold) =>
  (
    await rows<{ qty: number; value: number }>(
      "SELECT quantity::float AS qty,total_value::float AS value FROM inventory WHERE company_id=$1 AND stock_item_id=$2 AND location_id=$3",
      [sold.fixture.ctx.companyId, sold.fixture.goldenCoastStockItemId, sold.fixture.ctx.locationId]
    )
  )[0];

const saleState = async (sold: Sold) =>
  (
    await rows<{ optional: boolean; cost: number; profit: number }>(
      `SELECT v.optional,SUM(i.total_cost)::float AS cost,SUM(i.profit)::float AS profit
         FROM vouchers v JOIN sales_items i ON i.voucher_id=v.id WHERE v.id=$1 GROUP BY v.optional`,
      [sold.saleId]
    )
  )[0];

/** The sale's settlement vouchers that still count, in both companies. */
const settlement = () =>
  rows<{ number: string; company: number; amount: number }>(
    `SELECT voucher_number AS number,company_id AS company,total_amount::float AS amount
       FROM vouchers WHERE voucher_number LIKE $1 AND deleted_at IS NULL ORDER BY voucher_number`,
    [`GC-POS-${SALE}-%`]
  );

const balance = async (accountId: number) =>
  Number(
    (
      await rows<{ balance: string }>(
        `SELECT COALESCE(SUM(e.debit_amount::numeric-e.credit_amount::numeric),0) AS balance
           FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
          WHERE e.ledger_account_id=$1 AND v.deleted_at IS NULL AND v.optional=false`,
        [accountId]
      )
    )[0].balance
  );

const holds = (sold: Sold) =>
  rows<{ payable: number | null; open: boolean }>(
    `SELECT settlement_payable_usd::float AS payable,restored_at IS NULL AS open
       FROM sp_offload_suspended_sales WHERE sp_container_id=$1 AND voucher_id=$2 ORDER BY id`,
    [sold.containerId, sold.saleId]
  );

const finalizeMonth = (sold: Sold) =>
  pool.query("INSERT INTO sp_profit_splits (company_id,period_month,finalized_at) VALUES ($1,$2,now())", [
    sold.fixture.ctx.companyId,
    DAY.slice(0, 7),
  ]);

describe("the till sales of a reversed Golden Coast container", () => {
  it("stop counting with their cash settlement, and are posted again at the new cost", () =>
    withSoldContainer(async (sold) => {
      const { fixture } = sold;
      expect(await saleState(sold)).toEqual({ optional: false, cost: 212, profit: 288 });
      expect(await stock(sold)).toEqual({ qty: 6, value: 318 });
      const posted = await settlement();
      expect(posted.map((voucher) => [voucher.number, voucher.amount])).toEqual([
        [`GC-POS-${SALE}-create-CASH`, 500],
        [`GC-POS-${SALE}-create-CASH-HADI`, 500],
        [`GC-POS-${SALE}-create-PAYABLE`, 460],
      ]);
      const hadiCash = await balance(fixture.hadiCashAccountId);
      // The till credited the payable 460 and the settlement moved it on to Golden Coast sales cash.
      expect(await balance(sold.payableAccountId)).toBe(0);

      const reversed = await reverse(sold);
      expect(reversed.status, reversed.text).toBe(200);
      expect(reversed.body.heldSales).toEqual({ suspended: 1, leftPosted: 0 });
      expect((await saleState(sold)).optional).toBe(true);
      expect(await settlement()).toEqual([]);
      expect(await stock(sold)).toEqual({ qty: 0, value: 0 });
      expect(await balance(fixture.hadiCashAccountId)).toBeCloseTo(hadiCash - 500, 2);
      expect(await balance(sold.payableAccountId)).toBe(0);
      expect(await holds(sold)).toEqual([{ payable: 460, open: true }]);

      // Received again with 50 USD of duty: 55 a bale instead of 53.
      const again = await offload(fixture, sold.containerId, "gcheld-offload-again", "50");
      expect(again.status, again.text).toBe(200);
      expect(again.body.restoredSales).toEqual({ restored: 1, stillOptional: 0 });
      expect(await saleState(sold)).toEqual({ optional: false, cost: 220, profit: 280 });
      expect(await stock(sold)).toEqual({ qty: 6, value: 330 });
      const [hold] = await rows<{ id: number }>("SELECT id FROM sp_offload_suspended_sales WHERE voucher_id=$1", [
        sold.saleId,
      ]);
      expect(await settlement()).toEqual(
        posted.map((voucher) => ({ ...voucher, number: voucher.number.replace("-create-", `-reoffload${hold.id}-`) }))
      );
      expect(await balance(fixture.hadiCashAccountId)).toBeCloseTo(hadiCash, 2);
      expect(await balance(sold.payableAccountId)).toBe(0);
      expect(await holds(sold)).toEqual([{ payable: 460, open: false }]);

      // The sale posted again is still deleted together with its settlement.
      const deleted = await fixture.agent.delete(`/api/vouchers/${sold.saleId}`);
      expect(deleted.status, deleted.text).toBe(200);
      expect(await settlement()).toEqual([]);
      expect(await balance(fixture.hadiCashAccountId)).toBeCloseTo(hadiCash - 500, 2);
    }));

  it("stay posted when their month's profit split is final, and the reversal reports them", () =>
    withSoldContainer(async (sold) => {
      await finalizeMonth(sold);
      const posted = await settlement();

      // Without the four bales the sale keeps, the container's ten cannot leave.
      const short = await reverse(sold);
      expect([short.status, short.body.code, short.body.params]).toEqual([
        409,
        "GC_OFFLOAD_STOCK_HELD_BY_POSTED_SALES",
        { count: 1 },
      ]);
      expect(await stock(sold)).toEqual({ qty: 6, value: 318 });

      // Other stock of the item covers them: the reversal goes through and the sale still counts.
      await db.transaction((tx) =>
        adjustSpInventoryAtomic(tx, {
          companyId: sold.fixture.ctx.companyId,
          locationId: sold.fixture.ctx.locationId,
          stockItemId: sold.fixture.goldenCoastStockItemId,
          deltaQty: 4,
          incomingRate: 53,
          context: "Other stock of the item",
          sourceVoucherType: "TEST_RECEIPT",
          sourceVoucherId: sold.saleId,
        })
      );
      const reversed = await reverse(sold);
      expect(reversed.status, reversed.text).toBe(200);
      expect(reversed.body.heldSales).toEqual({ suspended: 0, leftPosted: 1 });
      expect(await saleState(sold)).toEqual({ optional: false, cost: 212, profit: 288 });
      expect(await settlement()).toEqual(posted);
      expect(await holds(sold)).toEqual([]);
    }));

  it("stay optional and held when their month became final before the container is offloaded again", () =>
    withSoldContainer(async (sold) => {
      const reversed = await reverse(sold);
      expect(reversed.status, reversed.text).toBe(200);
      expect(reversed.body.heldSales).toEqual({ suspended: 1, leftPosted: 0 });
      await finalizeMonth(sold);

      const again = await offload(sold.fixture, sold.containerId, "gcheld-offload-again", "50");
      expect(again.status, again.text).toBe(200);
      expect(again.body.restoredSales).toEqual({ restored: 0, stillOptional: 1 });
      expect((await saleState(sold)).optional).toBe(true);
      expect(await settlement()).toEqual([]);
      expect(await stock(sold)).toEqual({ qty: 10, value: 550 });
      expect(await holds(sold)).toEqual([{ payable: 460, open: true }]);
    }));

  it("stay posted when the user reversing the offload is not a member of the parent company", () =>
    withSoldContainer(async (sold) => {
      const posted = await settlement();
      await pool.query("DELETE FROM user_company_roles WHERE user_id=$1 AND company_id=$2", [
        sold.fixture.ctx.userId,
        sold.fixture.hadiCompanyId,
      ]);

      // Half of the sale's settlement is in the parent company, out of this user's reach.
      const reversed = await reverse(sold);
      expect([reversed.status, reversed.body.code, reversed.body.params]).toEqual([
        409,
        "GC_OFFLOAD_STOCK_HELD_BY_POSTED_SALES",
        { count: 1 },
      ]);
      expect((await saleState(sold)).optional).toBe(false);
      expect(await settlement()).toEqual(posted);
      expect(await holds(sold)).toEqual([]);
    }));
});
