/**
 * End a rental contract (server/routes/rental/units-contracts/contract-end.ts)
 * through the real app, one rolled-back transaction per test: not found and
 * other-company refusals change nothing; ending trims only unpaid future
 * months; the optional guarantee refund posts Dr Cash / Cr Security Deposits
 * Paid when the company is the tenant (ERP, Factory) and Dr Tenant Deposits /
 * Cr Cash when it is the landlord (Properties), or only logs the refund when
 * no cash account is given; a zero refund records nothing.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const today = new Date().toISOString().slice(0, 10);
const [thisYear, thisMonth] = today.split("-").map(Number);
const next = thisMonth === 12 ? { year: thisYear + 1, month: 1 } : { year: thisYear, month: thisMonth + 1 };
let seq = 0;

async function lease(w: FactoryWorld, module: "FACTORY" | "PROPERTIES", notes: string | null = null) {
  const unitId = await w.one(
    `INSERT INTO property_units (company_id, unit_number, unit_type, location_group, module)
     VALUES ($1, $2, 'SHOP', 'Block A', $3) RETURNING id`,
    [w.companyId, `${w.tag}-U${++seq}`, module]
  );
  const contractId = await w.one(
    `INSERT INTO property_contracts (company_id, unit_id, tenant_name, start_date, rental_amount, module, notes,
       guarantee_amount)
     VALUES ($1, $2, ' Rami Co ', '2026-01-01', 100, $3, $4, 300) RETURNING id`,
    [w.companyId, unitId, module, notes]
  );
  for (const [year, month, paid] of [
    [thisYear, thisMonth, 0],
    [next.year, next.month, 0],
    [next.year + 1, 1, 100],
  ]) {
    await w.q(
      `INSERT INTO property_monthly_ledger (company_id, module, contract_id, unit_id, year, month, expected_amount,
         paid_amount)
       VALUES ($1, $2, $3, $4, $5, $6, 100, $7)`,
      [w.companyId, module, contractId, unitId, year, month, paid]
    );
  }
  return { unitId, contractId, unitNumber: `${w.tag}-U${seq}` };
}

const cash = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
     VALUES ($1, $2, 'Till', 'Asset', '0', 'Dr') RETURNING id`,
    [w.companyId, `${w.tag}-CASH${++seq}`]
  );

const contractRow = async (w: FactoryWorld, id: number) =>
  (await w.q(`SELECT status, end_date::text, notes FROM property_contracts WHERE id = $1`, [id]))[0];

const refundRows = (w: FactoryWorld, contractId: number) =>
  w.q<{ amount: string; cash_account_id: number | null; notes: string; ledger_row_id: number | null }>(
    `SELECT amount::text, cash_account_id, notes, ledger_row_id FROM property_payments WHERE contract_id = $1`,
    [contractId]
  );

const refundVoucherLines = (w: FactoryWorld) =>
  w.q<{ voucher_type: string; name: string; debit: string; credit: string; narration: string }>(
    `SELECT v.voucher_type, la.name, ve.debit_amount::text AS debit, ve.credit_amount::text AS credit, ve.narration
       FROM vouchers v
       JOIN voucher_entries ve ON ve.voucher_id = v.id
       JOIN ledger_accounts la ON la.id = ve.ledger_account_id
      WHERE v.company_id = $1 AND v.deleted_at IS NULL AND v.description LIKE 'Guarantee refund on departure%'
      ORDER BY ve.debit_amount DESC`,
    [w.companyId]
  );

describe("end a rental contract", () => {
  it("returns 404 for a missing or foreign contract and changes nothing", () =>
    withFactoryWorld(async (w) => {
      const missing = await w.agent.post(`/api/factory/rental/contracts/2147483000/end`).send({ endDate: today });
      expect(missing.status).toBe(404);
      const { contractId } = await lease(w, "FACTORY");
      // Same company, wrong module: the Properties prefix must not see a Factory lease.
      const wrongModule = await w.agent
        .post(`/api/properties/rental/contracts/${contractId}/end`)
        .send({ endDate: today });
      expect(wrongModule.status).toBe(404);
      expect(await contractRow(w, contractId)).toMatchObject({ status: "ACTIVE", end_date: null });
    }));

  it("ends a tenant lease, trims unpaid future months and posts the deposit back to cash", () =>
    withFactoryWorld(async (w) => {
      const { contractId, unitNumber } = await lease(w, "FACTORY", "Signed 2026");
      const till = await cash(w);
      const res = await w.agent.post(`/api/factory/rental/contracts/${contractId}/end`).send({
        endDate: today,
        notes: "Moved out",
        refundGuarantee: true,
        refundAmount: "250.00",
        refundCashAccountId: till,
      });
      expect(res.status).toBe(200);
      expect(await contractRow(w, contractId)).toEqual({
        status: "ENDED",
        end_date: today,
        notes: "Signed 2026\nEND: Moved out",
      });
      const months = await w.q<{ year: number; month: number }>(
        `SELECT year, month FROM property_monthly_ledger WHERE contract_id = $1 ORDER BY year, month`,
        [contractId]
      );
      // The unpaid next month goes; the current month and the paid future month stay.
      expect(months).toEqual([
        { year: thisYear, month: thisMonth },
        { year: next.year + 1, month: 1 },
      ]);
      const narration = `Guarantee refund on departure - Block A/${unitNumber}`;
      expect(await refundVoucherLines(w)).toEqual([
        { voucher_type: "Receipt", name: "Till", debit: "250.00", credit: "0.00", narration },
        { voucher_type: "Receipt", name: "Security Deposits Paid", debit: "0.00", credit: "250.00", narration },
      ]);
      expect(await refundRows(w, contractId)).toEqual([
        { amount: "250.00", cash_account_id: till, notes: `[Guarantee refund] ${narration}`, ledger_row_id: null },
      ]);
      const audits = await w.q(
        `SELECT changes FROM audit_log WHERE table_name = 'property_contracts' AND record_id = $1`,
        [String(contractId)]
      );
      expect(audits).toEqual([
        { changes: { status: { old: "ACTIVE", new: "ENDED" }, endDate: { old: null, new: today } } },
      ]);
    }));

  it("returns a landlord deposit from Tenant Deposits with the tenant name and refund note", () =>
    withFactoryWorld(async (w) => {
      const { contractId, unitNumber } = await lease(w, "PROPERTIES");
      const till = await cash(w);
      const res = await w.agent.post(`/api/properties/rental/contracts/${contractId}/end`).send({
        endDate: today,
        refundGuarantee: true,
        refundAmount: "300",
        refundCashAccountId: till,
        refundNotes: "cleared keys",
      });
      expect(res.status).toBe(200);
      const narration = `Guarantee refund on departure - Block A/${unitNumber} - Tenant: Rami Co - cleared keys`;
      expect(await refundVoucherLines(w)).toEqual([
        { voucher_type: "Payment", name: "Tenant Deposits", debit: "300.00", credit: "0.00", narration },
        { voucher_type: "Payment", name: "Till", debit: "0.00", credit: "300.00", narration },
      ]);
      // Without new notes the original contract notes are kept.
      expect((await contractRow(w, contractId)).notes).toBeNull();
    }));

  it("only logs a refund paid outside the books when no cash account is given", () =>
    withFactoryWorld(async (w) => {
      const { contractId } = await lease(w, "FACTORY");
      const res = await w.agent
        .post(`/api/factory/rental/contracts/${contractId}/end`)
        .send({ endDate: today, refundGuarantee: true, refundAmount: "80" });
      expect(res.status).toBe(200);
      expect(await refundVoucherLines(w)).toEqual([]);
      expect(await refundRows(w, contractId)).toEqual([
        expect.objectContaining({ amount: "80.00", cash_account_id: null, ledger_row_id: null }),
      ]);
    }));

  it("records no refund for a zero amount or when the refund is not requested", () =>
    withFactoryWorld(async (w) => {
      const first = await lease(w, "FACTORY");
      const second = await lease(w, "FACTORY");
      const till = await cash(w);
      const zero = await w.agent
        .post(`/api/factory/rental/contracts/${first.contractId}/end`)
        .send({ endDate: today, refundGuarantee: true, refundAmount: "0", refundCashAccountId: till });
      const notRequested = await w.agent
        .post(`/api/factory/rental/contracts/${second.contractId}/end`)
        .send({ endDate: today, refundAmount: "50", refundCashAccountId: till });
      expect([zero.status, notRequested.status]).toEqual([200, 200]);
      expect(await refundVoucherLines(w)).toEqual([]);
      expect(await refundRows(w, first.contractId)).toEqual([]);
      expect(await refundRows(w, second.contractId)).toEqual([]);
      expect((await contractRow(w, first.contractId)).status).toBe("ENDED");
    }));

  it("refuses to end an ended contract again and writes no second refund", () =>
    withFactoryWorld(async (w) => {
      const { contractId } = await lease(w, "FACTORY");
      const till = await cash(w);
      const body = { endDate: today, refundGuarantee: true, refundAmount: "80" };
      expect((await w.agent.post(`/api/factory/rental/contracts/${contractId}/end`).send(body)).status).toBe(200);
      const auditsBefore = await w.q(
        `SELECT id FROM audit_log WHERE table_name = 'property_contracts' AND record_id = $1`,
        [String(contractId)]
      );
      for (const again of [body, { ...body, refundCashAccountId: till }]) {
        const res = await w.agent.post(`/api/factory/rental/contracts/${contractId}/end`).send(again);
        expect(res.status).toBe(409);
        expect(res.body.message).toBe("Contract is already ended");
      }
      expect(await refundRows(w, contractId)).toHaveLength(1);
      expect(await refundVoucherLines(w)).toEqual([]);
      expect(
        await w.q(`SELECT id FROM audit_log WHERE table_name = 'property_contracts' AND record_id = $1`, [
          String(contractId),
        ])
      ).toEqual(auditsBefore);
    }));
});
