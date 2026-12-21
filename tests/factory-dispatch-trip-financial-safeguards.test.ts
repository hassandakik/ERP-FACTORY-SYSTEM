/**
 * Safeguards around a financially posted truck, over HTTP and in PostgreSQL:
 * posting freezes the signed bales and writes the receivable through the
 * voucher engine only (no customer_balances row); the truck cannot be
 * physically reopened, the original order's invoice cannot be reverted around
 * it, and its vouchers cannot be edited or deleted through the generic voucher
 * screens or directly in the database; reversing it needs a supervisor and an
 * explicit confirmation; and every trip financial table is under forced
 * company row-level security.
 */
import { describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { retireVouchersTx } from "../server/services/accounting/voucher-retirement/voucherRetirement";
import { assertVoucherEditableTx } from "../server/services/accounting/voucherCorrectionHelpers";
import { dispatchBase, loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { businessWrites, recordWorldQueries } from "./helpers/recordWorldQueries";
import { defined } from "@shared/defined";
import { COMPANY_SCOPE_POLICY } from "../server/schema/companyScopePolicy.mjs";

const customerBalanceRows = async (w: FactoryWorld) =>
  (await w.q(`SELECT count(*)::int AS n FROM customer_balances WHERE company_id = $1`, [w.companyId]))[0].n;

describe("posted truck safeguards", () => {
  it("freezes the signed bales and posts no customer_balances row", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "12.00"]);
      const before = await customerBalanceRows(w);
      const { dispatchId, posting } = await postedTrip(w, orderId, [bales[0].reference, bales[1].reference]);
      expect(posting.voucherIds.length).toBeGreaterThan(0);
      expect(await customerBalanceRows(w)).toBe(before);
      const frozen = await w.q(
        `SELECT b.bale_id FROM factory_dispatch_trip_financial_bales b
           JOIN factory_dispatch_trip_financials f ON f.id = b.financial_id
          WHERE f.dispatch_id = $1 ORDER BY b.bale_id`,
        [dispatchId]
      );
      expect(frozen.map((row) => Number(row.bale_id))).toEqual(bales.map((b) => b.baleId).sort((a, b) => a - b));
    }));

  it("refuses to reopen the truck or revert the original invoice around it", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      const { dispatchId } = await postedTrip(w, orderId, [bales[0].reference]);
      const reopen = await w.agent
        .post(`${dispatchBase(orderId)}/${dispatchId}/reopen`)
        .send({ reason: "Recount the truck please" });
      expect(reopen.status, reopen.text).toBe(409);

      await w.q(`UPDATE customer_orders SET status = 'FINALIZED', invoice_number = $2 WHERE id = $1`, [
        orderId,
        `INV-${w.tag}`,
      ]);
      const revert = await w.agent.post(`/api/factory/customer-orders/${orderId}/unfinalize`).send({});
      // The posted-truck gate refuses it first; the revert handler also refuses
      // (DISPATCH_FINANCIAL_REVERSAL_REQUIRED) as a second line of defence.
      expect([revert.status, revert.body.code]).toEqual([409, "POSTED_DISPATCH_LOCK"]);
      const [order] = await w.q(`SELECT status FROM customer_orders WHERE id = $1`, [orderId]);
      expect(order.status).toBe("FINALIZED");
    }));

  it("locks the truck's vouchers against generic deletion and direct database edits", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      const { posting } = await postedTrip(w, orderId, [bales[0].reference]);
      const voucherId = Number(posting.voucherIds[0]);

      const deleted = await w.agent.delete(`/api/vouchers/${voucherId}`).send({ reason: "Tidy up" });
      expect(deleted.status, deleted.text).toBeGreaterThanOrEqual(400);
      const [voucher] = await w.q(`SELECT deleted_at FROM vouchers WHERE id = $1`, [voucherId]);
      expect(voucher.deleted_at).toBeNull();
      // The shared retirement and edit services refuse trip-owned vouchers themselves.
      await expect(
        db.transaction((tx) =>
          retireVouchersTx(tx, {
            companyId: w.companyId,
            voucherIds: [voucherId],
            reason: "test",
            actor: { userId: w.userId, username: w.username },
          })
        )
      ).rejects.toThrow(/^DISPATCH_TRIP_VOUCHER_LOCKED/);
      await expect(
        db.transaction((tx) => assertVoucherEditableTx(tx, voucherId, { companyId: w.companyId }))
      ).rejects.toMatchObject({ code: "DISPATCH_TRIP_VOUCHER_LOCKED" });

      await w.q("SAVEPOINT trip_voucher");
      await expect(w.q(`UPDATE vouchers SET description = 'edited' WHERE id = $1`, [voucherId])).rejects.toThrow(
        /Source-owned Factory dispatch voucher cannot be changed or retired/
      );
      await w.q("ROLLBACK TO SAVEPOINT trip_voucher");
      await expect(
        w.q(`UPDATE voucher_entries SET narration = 'edited' WHERE voucher_id = $1`, [voucherId])
      ).rejects.toThrow(/Source-owned Factory dispatch voucher cannot be changed or retired/);
      await w.q("ROLLBACK TO SAVEPOINT trip_voucher");
      // An entry from another voucher cannot be moved into a trip voucher either.
      const otherVoucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount)
         VALUES ($1, $2, 'Journal', '2026-06-01', 0) RETURNING id`,
        [w.companyId, `${w.tag}-J`]
      );
      const journal = await w.one(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
         SELECT $1, ledger_account_id, 1, 0 FROM voucher_entries WHERE voucher_id = $2 LIMIT 1 RETURNING id`,
        [otherVoucher, voucherId]
      );
      expect(journal).toBeGreaterThan(0);
      await expect(
        w.q(`UPDATE voucher_entries SET voucher_id = $1 WHERE id = $2`, [voucherId, journal])
      ).rejects.toThrow(/Cannot transfer an entry into a finalized Factory dispatch voucher/);
      await w.q("ROLLBACK TO SAVEPOINT trip_voucher");
    }));

  it("needs a supervisor and an explicit confirmation to reverse a posted truck", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      const { dispatchId } = await postedTrip(w, orderId, [bales[0].reference]);
      const url = `${dispatchBase(orderId)}/${dispatchId}/financial-reverse`;
      const reason = "Customer disputed the truck";
      const manager = await w.agentFor("Manager");
      expect((await manager.post(url).send({ confirm: true, reason })).status).toBe(403);
      const unconfirmed = await w.agent.post(url).send({ confirm: false, reason });
      expect(unconfirmed.status).toBeGreaterThanOrEqual(400);
      const [financial] = await w.q(`SELECT status FROM factory_dispatch_trip_financials WHERE dispatch_id = $1`, [
        dispatchId,
      ]);
      expect(financial.status).toBe("POSTED");
    }));
});

describe("dispatch release readiness", () => {
  it("is a supervisor-only, company-scoped, read-only check of the installed safeguards", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      await postedTrip(w, orderId, [bales[0].reference]);
      const url = (id: number) => `/api/factory/customer-orders/${id}/loading-dispatches/release-readiness`;
      let res: Awaited<ReturnType<typeof w.agent.get>> | undefined;
      const issued = await recordWorldQueries(w.client, async () => {
        res = await w.agent.get(url(orderId));
      });
      expect(defined(res, "res").status, defined(res, "res").text).toBe(200);
      expect(defined(res, "res").body).toMatchObject({ orderId, companyId: w.companyId, readOnly: true });
      expect(defined(res, "res").body.reconciliation.ready).toBe(true);
      expect(defined(res, "res").body.invoice.ready).toBe(true);
      expect(businessWrites(issued)).toEqual([]);

      const foreign = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`,
        [`${w.tag}X`]
      );
      const foreignCustomer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Other') RETURNING id`,
        [foreign, `${w.tag}XC`]
      );
      const foreignOrder = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, status) VALUES ($1, $2, '2026-06-01', 'LOADING') RETURNING id`,
        [foreign, foreignCustomer]
      );
      expect((await w.agent.get(url(foreignOrder))).status).toBe(404);
      expect((await (await w.agentFor("Manager")).get(url(orderId))).status).toBe(403);
    }));
});

describe("trip financial tables", () => {
  it("are under forced company row-level security", async () => {
    const tables = [
      "factory_dispatch_financial_events",
      "factory_dispatch_trip_charges",
      "factory_dispatch_trip_financials",
    ];
    const { rows } = await pool.query(
      `SELECT c.relname AS name, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced,
              (SELECT array_agg(p.qual) FROM pg_policies p WHERE p.tablename = c.relname) AS policies
         FROM pg_class c WHERE c.relname = ANY($1::text[]) ORDER BY c.relname`,
      [tables]
    );
    expect(rows.map((row) => row.name)).toEqual(tables);
    for (const row of rows) {
      expect(row, row.name).toMatchObject({ enabled: true, forced: true });
      expect(row.policies, row.name).toContain(COMPANY_SCOPE_POLICY);
    }
  });
});
