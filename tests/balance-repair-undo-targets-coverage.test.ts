/**
 * /api/admin/repair-balances/undo when the rows a stored run would give back
 * are no longer there, through the real app inside one rolled-back
 * transaction. A deleted transfer whose voucher or ledger account no longer
 * exists is refused with 409 REPAIR_UNDO_TARGET_MISSING (a row that exists in
 * another company is still 404), and a retired orphan voucher whose original
 * number has been taken by another voucher is refused with 409
 * REPAIR_UNDO_NUMBER_TAKEN. Every refusal changes nothing and leaves the run
 * undoable. Kept in its own file: the privileged mutation rate limit caps the
 * requests one file can make.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  balanceRepairState,
  balanceRepairTransferRows,
  seedBalanceRepair,
  type BalanceRepairSeed,
} from "./helpers/balanceRepairFixture";
import { snapshotFingerprint } from "../server/services/balance-repair/repairRunHelpers";

const APPLY = "/api/admin/repair-balances/apply";
const UNDO = "/api/admin/repair-balances/undo";

async function forgeRun(w: FactoryWorld, label: string, items: unknown[]) {
  const snapshot = { ledgerSnapshots: [], voucherEntriesAdded: [] };
  const repairRunId = await w.one(
    `INSERT INTO audit_log (user_id, username, company_id, action, table_name, record_identifier, changes)
     VALUES ('test', 'test', $1, 'repair', 'balance_repair_runs', $2, $3::jsonb) RETURNING id`,
    [w.companyId, label, JSON.stringify({ fingerprint: { new: snapshotFingerprint(snapshot) }, items: { new: items } })]
  );
  return { repairRunId, snapshot };
}

const reversals = (w: FactoryWorld, repairRunId: number) =>
  w.q(`SELECT id FROM audit_log WHERE table_name = 'balance_repair_runs' AND action = 'reverse' AND record_id = $1`, [
    repairRunId,
  ]);

async function orphanVoucher(w: FactoryWorld, seed: BalanceRepairSeed) {
  const [row] = await w.q<{ deleted: boolean; number: string }>(
    `SELECT deleted_at IS NOT NULL AS deleted, voucher_number AS number FROM vouchers WHERE id = $1`,
    [seed.toOrphanVoucherId]
  );
  return row;
}

describe("balance repair undo of rows that are gone", () => {
  it("refuses a stored transfer naming a missing voucher or ledger account with 409, and another company's with 404", () =>
    withFactoryWorld(async (w) => {
      const seed = await seedBalanceRepair(w);
      const otherCash = await w.one(`SELECT id FROM ledger_accounts WHERE company_id = $1 AND code = $2`, [
        seed.otherCompanyId,
        `${w.tag}OC`,
      ]);
      const otherVoucher = await w.one(`SELECT id FROM vouchers WHERE company_id = $1 AND voucher_number = $2`, [
        seed.otherCompanyId,
        `${w.tag}-TT3`,
      ]);
      const ownLedger = { kind: "ledger", id: seed.driftLedgerId, oldPaid: 7 };
      const transfer = (change: Record<string, unknown>) => ({
        kind: "transfer",
        row: {
          id: 2147480000,
          transfer_type: "Cash",
          from_company_id: w.companyId,
          to_company_id: seed.otherCompanyId,
          transfer_date: "2026-05-10",
          amount: "70.00",
          from_ledger_account_id: seed.cashId,
          to_ledger_account_id: otherCash,
          from_voucher_id: null,
          to_voucher_id: null,
          description: "forged",
          source_payment_id: null,
          created_at: "2026-05-10 00:00:00",
          ...change,
        },
      });
      const cases: Array<[string, Record<string, unknown>, number, string]> = [
        ["missing voucher", { from_voucher_id: 2147480001 }, 409, "REPAIR_UNDO_TARGET_MISSING"],
        ["missing to-side voucher", { to_voucher_id: 2147480002 }, 409, "REPAIR_UNDO_TARGET_MISSING"],
        ["missing ledger account", { to_ledger_account_id: 2147480003 }, 409, "REPAIR_UNDO_TARGET_MISSING"],
        ["another company's voucher", { from_voucher_id: otherVoucher }, 404, "REPAIR_SNAPSHOT_OUTSIDE_COMPANY"],
      ];
      const before = await balanceRepairState(w, seed);
      for (const [label, change, status, code] of cases) {
        const { repairRunId, snapshot } = await forgeRun(w, label, [ownLedger, transfer(change)]);
        const res = await w.agent.post(UNDO).send({ repairRunId, snapshot });
        expect(res.status, label).toBe(status);
        expect(res.body.code, label).toBe(code);
        expect(await balanceRepairState(w, seed), label).toEqual(before);
        expect(await w.q(`SELECT id FROM inter_company_transfers WHERE id = 2147480000`), label).toEqual([]);
        expect(await reversals(w, repairRunId), label).toEqual([]);
      }
    }));

  it("refuses the undo of a real run whose retired transfer voucher has since been deleted", () =>
    withFactoryWorld(async (w) => {
      const seed = await seedBalanceRepair(w);
      const applied = await w.agent.post(APPLY).send({});
      expect(applied.status, JSON.stringify(applied.body)).toBe(200);
      const { snapshot, repairRunId } = applied.body;
      await w.q(`DELETE FROM voucher_entries WHERE voucher_id = $1`, [seed.toOrphanVoucherId]);
      await w.q(`DELETE FROM vouchers WHERE id = $1`, [seed.toOrphanVoucherId]);
      const appliedState = await balanceRepairState(w, seed);
      const transfersApplied = await balanceRepairTransferRows(w, seed);

      const res = await w.agent.post(UNDO).send({ repairRunId, snapshot });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("REPAIR_UNDO_TARGET_MISSING");
      expect(res.body.message).toContain("a voucher");
      expect(await balanceRepairState(w, seed)).toEqual(appliedState);
      expect(await balanceRepairTransferRows(w, seed)).toEqual(transfersApplied);
      expect(await reversals(w, repairRunId)).toEqual([]);
    }));

  it("refuses to give back a voucher number taken since the repair, then undoes once it is free again", () =>
    withFactoryWorld(async (w) => {
      const seed = await seedBalanceRepair(w);
      const transfersBefore = await balanceRepairTransferRows(w, seed);
      const applied = await w.agent.post(APPLY).send({});
      expect(applied.status, JSON.stringify(applied.body)).toBe(200);
      const { snapshot, repairRunId } = applied.body;
      const originalNumber = `${w.tag}-TT1`;
      expect(snapshot.orphanedVouchersDeleted).toEqual([
        expect.objectContaining({ id: seed.toOrphanVoucherId, voucherNumber: originalNumber }),
      ]);
      const retired = await orphanVoucher(w, seed);
      expect(retired.deleted).toBe(true);
      expect(retired.number).not.toBe(originalNumber);

      // Another voucher now carries the number the apply released.
      const squatter = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description)
         VALUES ($1, $2, 'Receipt', '2026-05-11', '1.00', 'reused number') RETURNING id`,
        [w.companyId, originalNumber]
      );
      const appliedState = await balanceRepairState(w, seed);
      const transfersApplied = await balanceRepairTransferRows(w, seed);

      const refused = await w.agent.post(UNDO).send({ repairRunId, snapshot });
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe("REPAIR_UNDO_NUMBER_TAKEN");
      expect(refused.body.message).toContain(originalNumber);
      expect(await balanceRepairState(w, seed)).toEqual(appliedState);
      expect(await balanceRepairTransferRows(w, seed)).toEqual(transfersApplied);
      expect(await orphanVoucher(w, seed)).toEqual(retired);
      expect(await reversals(w, repairRunId)).toEqual([]);

      // With the number free again the same run undoes.
      await w.q(`DELETE FROM vouchers WHERE id = $1`, [squatter]);
      const undone = await w.agent.post(UNDO).send({ repairRunId, snapshot });
      expect(undone.status, JSON.stringify(undone.body)).toBe(200);
      expect(await orphanVoucher(w, seed)).toEqual({ deleted: false, number: originalNumber });
      expect(await balanceRepairTransferRows(w, seed)).toEqual(transfersBefore);
      expect(await reversals(w, repairRunId)).toHaveLength(1);
    }));
});
