import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("Properties guarantee receipt history", () => {
  it.each([true, false])("reuses a renamed control account (protected code: %s) and lists its voucher once", (protectedCode) =>
    withFactoryWorld(async (w) => {
      const unitId = await w.one(
        `INSERT INTO property_units (company_id, unit_number, unit_type, location_group, module)
         VALUES ($1, 'A3', 'WAREHOUSE', 'Kolwezi', 'PROPERTIES') RETURNING id`,
        [w.companyId]
      );
      const contractId = await w.one(
        `INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount, module, guarantee_amount)
         VALUES ($1, $2, 'Example tenant', '2026-01-01', 100, 'PROPERTIES', 1400) RETURNING id`,
        [w.companyId, unitId]
      );
      const depositId = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type)
         VALUES ($1, $2, $3, 'Liability') RETURNING id`,
        [w.companyId, protectedCode ? 'TENANT-DEP-123456' : 'LEGACY-DEP-123456', protectedCode ? 'Guarantees for Renters' : 'Tenant Deposits']
      );
      if (protectedCode) await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type)
         VALUES ($1, 'UNRELATED', 'Tenant Deposits', 'Liability') RETURNING id`,
        [w.companyId]
      );
      if (!protectedCode) {
        const rename = await w.agent.put(`/api/ledger-accounts/${depositId}`).send({ name: 'Guarantees for Renters' });
        expect(rename.status, JSON.stringify(rename.body)).toBe(200);
      }
      const cashId = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type)
         VALUES ($1, 'TEST-CASH', 'Renamed cash', 'Cash') RETURNING id`,
        [w.companyId]
      );
      const date = new Date().toISOString().slice(0, 10);
      const posted = await w.agent.post(`/api/properties/rental/contracts/${contractId}/guarantee-to-statement`).send({
        amount: "1400.00", cashAccountId: cashId, paymentDate: date,
      });
      expect(posted.status, JSON.stringify(posted.body)).toBe(200);
      const vouchers = await w.q<{ id: number; ledger_account_id: number; credit: string }>(
        `SELECT v.id, e.ledger_account_id, e.credit_amount::text AS credit
           FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
          WHERE v.company_id = $1 AND v.voucher_type = 'Receipt' AND e.credit_amount > 0
            AND v.deleted_at IS NULL`,
        [w.companyId]
      );
      expect(vouchers).toHaveLength(1);
      expect(vouchers[0]).toMatchObject({ ledger_account_id: depositId, credit: "1400.00" });
      const voucherId = vouchers[0].id;
      // A display-name change must not alter the reporting identity.
      await w.q("UPDATE ledger_accounts SET name = 'Another name' WHERE id = $1", [depositId]);
      for (const view of ["", "?view=warehouse-reconciliation"]) {
        const response = await w.agent.get(`/api/properties/rental/payments${view}`);
        expect(response.status, JSON.stringify(response.body)).toBe(200);
        expect(response.body.filter((row: { voucherId: number }) => row.voucherId === voucherId)).toEqual([
          expect.objectContaining({
            id: -voucherId, voucherId, contractId, amount: "1400.00",
            notes: "[Guarantee Received] Kolwezi/A3", readOnly: true,
            reconciliationCategory: "GUARANTEE", receiptKind: "GUARANTEE_DEPOSIT",
          }),
        ]);
      }
      expect((await w.agent.get("/api/factory/rental/payments")).body).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ voucherId })])
      );
      const paymentRows = await w.q("SELECT id FROM property_payments WHERE voucher_id = $1", [voucherId]);
      expect(paymentRows).toHaveLength(0);
    }));
});
