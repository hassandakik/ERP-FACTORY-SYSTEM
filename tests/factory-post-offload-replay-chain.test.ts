/**
 * A saved post-offload charge over HTTP, through the full middleware chain:
 * once the charge commits, the supplier's historical production costs are
 * replayed with an exact undo snapshot, the accounting, inventory and report
 * state is reconciled and audited, and the response says so. When a
 * company-wide replay safety gate fails, the charge still saves but the
 * response says the historical costs need repair. Quantities never move.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

async function offloadedContainer(w: FactoryWorld) {
  const supplierId = await w.one(
    `INSERT INTO factory_suppliers (company_id, name, is_active) VALUES ($1, 'Chain Supplier', true) RETURNING id`,
    [w.companyId]
  );
  const ledgerAccountId = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side, active)
     VALUES ($1, $2, 'Post-offload charges', 'Expense', '0', 'Dr', true) RETURNING id`,
    [w.companyId, `${w.tag}CHG`]
  );
  const containerId = await w.one(
    `INSERT INTO factory_containers
       (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd, fx_rate_confirmed,
        fx_rate_source, rate_per_kg, rate_per_kg_usd, total_kg, actual_received_kg, status, arrival_date,
        duty_status, freight, other_charges, commission_amount, final_payable_amount, final_payable_amount_usd)
     VALUES ($1, $2, $3, 'USD', '1', true, 'manual', '2.000000', '2.000000', '100.000', '100.000', 'OFFLOADED',
             '2026-06-08', 'NONE', '0', '0', '0', '200.00', '200.00')
     RETURNING id`,
    [w.companyId, `${w.tag}C`, supplierId]
  );
  await w.q(
    `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd)
     VALUES ($1, $2, '100.000', '0', '2.0000000', '2.0000000')`,
    [w.companyId, containerId]
  );
  const charge = (amount: string) => ({
    charges: [{ description: "Late duty", amount, currencyCode: "USD", ledgerAccountId }],
    txDate: "2026-06-10",
  });
  return { supplierId, containerId, charge };
}

const quantities = (w: FactoryWorld, containerId: number) =>
  w.q(`SELECT received_kg, used_kg FROM factory_raw_stock WHERE container_id = $1`, [containerId]);

describe("post-offload charge replay and reconciliation chain", () => {
  it("replays historical costs with an exact undo log and reports a fully reconciled charge", () =>
    withFactoryWorld(async (w) => {
      const { supplierId, containerId, charge } = await offloadedContainer(w);
      const kgBefore = await quantities(w, containerId);

      const saved = await w.agent
        .post(`/api/factory/containers/${containerId}/post-offload-charges`)
        .send(charge("20"));
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.historicalReplay, JSON.stringify(saved.body.historicalReplay)).toMatchObject({
        status: "applied",
        containerId,
        supplierId,
      });
      expect(saved.body).toMatchObject({
        historicalCostsRecalculated: true,
        historicalRepairRequired: false,
        postOffloadFullyReconciled: true,
        postOffloadRepairRequired: false,
        accountingReconciled: true,
        inventoryReconciled: true,
        postOffloadReconciliation: {
          status: "reconciled",
          containerId,
          accounting: { issues: [] },
          inventory: { containerCostPerKgUsd: "2.200000", issues: [] },
          reports: { serverReadCacheInvalidated: true },
        },
      });
      // The client refetches exactly these reports after the charge.
      expect(saved.body.postOffloadReconciliation.reports.queryKeys).toEqual(
        expect.arrayContaining(["/api/factory/containers", "/api/factory/raw-stock", "/api/factory/bales"])
      );

      // Reconciliation leaves the charge's voucher with complete, balanced
      // dual-currency amounts and its daybook link in place.
      const [linked] = await w.q(
        `SELECT voucher_id, daybook_entry_id FROM factory_offload_additional_charges WHERE container_id = $1`,
        [containerId]
      );
      expect(linked.daybook_entry_id).not.toBeNull();
      const entries = await w.q(
        `SELECT transaction_currency, transaction_debit_amount::float AS tx_debit, transaction_credit_amount::float AS tx_credit,
                base_debit_amount::float AS base_debit, base_credit_amount::float AS base_credit, rate_convention
         FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
        [linked.voucher_id]
      );
      expect(entries).toEqual([
        {
          transaction_currency: "USD",
          tx_debit: 20,
          tx_credit: 0,
          base_debit: 20,
          base_credit: 0,
          rate_convention: "IDENTITY",
        },
        {
          transaction_currency: "USD",
          tx_debit: 0,
          tx_credit: 20,
          base_debit: 0,
          base_credit: 20,
          rate_convention: "IDENTITY",
        },
      ]);

      const [undo] = await w.q(`SELECT operation_type FROM factory_recalc_undo_log WHERE id = $1 AND company_id = $2`, [
        saved.body.exactReplayUndoLogId,
        w.companyId,
      ]);
      expect(undo.operation_type).toBe("HISTORICAL_REPLAY_EXACT");
      const actions = (
        await w.q(`SELECT action FROM audit_log WHERE company_id = $1 AND action LIKE 'post_offload_%'`, [w.companyId])
      ).map((row) => row.action);
      expect(actions).toEqual(
        expect.arrayContaining(["post_offload_historical_replay_applied", "post_offload_reconciliation_completed"])
      );
      expect(await quantities(w, containerId)).toEqual(kgBefore);
    }));

  it("saves the charge but reports a required repair when a company-wide replay gate fails", () =>
    withFactoryWorld(async (w) => {
      const { supplierId, containerId, charge } = await offloadedContainer(w);
      // A legacy valued adjustment with no valuation basis fails the replay safety gate.
      const adjustmentId = await w.one(
        `INSERT INTO factory_raw_material_adjustments (company_id, supplier_id, type, kg, cost_per_kg, currency_code, date)
         VALUES ($1, $2, 'ADD', 10, 3, 'USD', '2026-06-01') RETURNING id`,
        [w.companyId, supplierId]
      );
      await w.q(`UPDATE factory_raw_material_adjustments SET valuation_basis = NULL WHERE id = $1`, [adjustmentId]);

      const saved = await w.agent
        .post(`/api/factory/containers/${containerId}/post-offload-charges`)
        .send(charge("20"));
      expect(saved.status, saved.text).toBe(200);
      expect(["blocked", "failed"]).toContain(saved.body.historicalReplay.status);
      expect(saved.body).toMatchObject({ historicalCostsRecalculated: false, historicalRepairRequired: true });
      expect(saved.body.message).toMatch(/require repair/);
      const charges = await w.q(`SELECT id FROM factory_offload_additional_charges WHERE container_id = $1`, [
        containerId,
      ]);
      expect(charges).toHaveLength(1);
    }));
});
