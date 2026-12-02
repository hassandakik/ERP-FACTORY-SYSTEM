/**
 * Factory supplier operational views count only real payments, over HTTP in
 * a rolled-back world. Internal journals that debit a supplier are not cash
 * paid to it: FACTORY-PAY- (the payment's own engine mirror), FACTORY-SFX-
 * (the ledger mirror of an FX transfer the views already read from
 * factory_supplier_fx_transfers), FACTORY-PAYABLE-RECLASS- (audited payee
 * reattribution, e.g. ABO JABER) and FACTORY-CORRECTION- (accounting repairs).
 * The directory card, the balance, the settlement statement and both broker
 * statements ignore them; the authoritative ledger balance keeps every one.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const INTERNAL = [
  ["FACTORY-PAY-", "100"],
  ["FACTORY-SFX-", "200"],
  ["FACTORY-PAYABLE-RECLASS-", "300"],
  ["FACTORY-CORRECTION-", "400"],
] as const;

async function supplierWithJournals(w: FactoryWorld, broker: boolean) {
  const supplierId = await w.one(
    `INSERT INTO factory_suppliers (company_id, name, is_active, is_broker) VALUES ($1, $2, true, $3) RETURNING id`,
    [w.companyId, `${w.tag} ${broker ? "Broker" : "Supplier"}`, broker]
  );
  await w.q(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd,
       fx_rate_confirmed, fx_rate_source, rate_per_kg, total_kg, actual_received_kg, status, arrival_date,
       duty_status, freight, other_charges, commission_amount)
     VALUES ($1, $2, $3, 'USD', '1', true, 'manual', '1.00', '10000', '10000', 'OFFLOADED', '2026-06-08',
       'NONE', '0', '0', '0')`,
    [w.companyId, `${w.tag}C${supplierId}`, supplierId]
  );
  const cash = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, $2::varchar, $2::text, 'Cash', '0', TRUE) RETURNING id`,
    [w.companyId, `${w.tag}CASH${supplierId}`]
  );
  const journal = async (voucherNumber: string, amount: string) => {
    const voucherId = await w.one(
      `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, optional)
       VALUES ($1, 'Journal', $2, '2026-06-10', $3, 'USD', false) RETURNING id`,
      [w.companyId, voucherNumber, amount]
    );
    await w.q(
      `INSERT INTO voucher_entries (voucher_id, factory_supplier_id, debit_amount, credit_amount)
       VALUES ($1, $2, $3, '0')`,
      [voucherId, supplierId, amount]
    );
    await w.q(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, '0', $3)`,
      [voucherId, cash, amount]
    );
  };
  // The one real payment, then the internal journals.
  await journal(`PAY-${w.tag}-${supplierId}`, "1000");
  for (const [prefix, amount] of INTERNAL) await journal(`${prefix}${w.tag}-${supplierId}`, amount);
  return supplierId;
}

// Goods 10,000 less the single 1,000 payment; the ledger sees all five debits.
const OPERATIONAL_NET = "9000.00";
const LEDGER_BALANCE = -2000;

describe("factory supplier operational views ignore internal journals", () => {
  it("directory card, balance and settlement statement count only the real payment", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await supplierWithJournals(w, false);

      const list = await w.agent.get("/api/factory/suppliers/with-balances");
      expect(list.status, list.text).toBe(200);
      const card = list.body.find((row: { id: number }) => row.id === supplierId);
      expect(card.settlementBalances).toEqual([{ currencyCode: "USD", balance: OPERATIONAL_NET }]);
      expect(card.operationalMemo.totalValue).toBe(OPERATIONAL_NET);
      expect(Number(card.ledgerBalance)).toBe(LEDGER_BALANCE);

      const balance = await w.agent.get(`/api/factory/suppliers/${supplierId}/balance`);
      expect(balance.body.operationalMemo.outstandingUsd).toBe(OPERATIONAL_NET);
      expect(Number(balance.body.ledgerBalance)).toBe(LEDGER_BALANCE);

      const statement = await w.agent.get(`/api/factory/suppliers/${supplierId}/statement`);
      expect(statement.body.currencyGroups).toEqual([
        expect.objectContaining({ currencyCode: "USD", totalPaid: "1000.00", netPayable: OPERATIONAL_NET }),
      ]);
    }));

  it("both broker statements count only the real payment", () =>
    withFactoryWorld(async (w) => {
      const brokerId = await supplierWithJournals(w, true);

      const visual = await w.agent.get(`/api/factory/suppliers/${brokerId}/broker-visual-statement`);
      expect(visual.status, visual.text).toBe(200);
      expect(visual.body.paidByCurrency).toEqual({ USD: 1000 });
      expect(visual.body.payments.map((payment: { notes: string }) => payment.notes)).toEqual([
        `PAY-${w.tag}-${brokerId}`,
      ]);
      expect(Number(visual.body.ledgerView.broker.ledgerBalanceUsd)).toBe(LEDGER_BALANCE);

      const ledger = await w.agent.get(`/api/factory/suppliers/${brokerId}/broker-statement`);
      expect(ledger.body.currencyLedgers).toEqual([
        expect.objectContaining({ totalPaid: "1000.00", netBalance: OPERATIONAL_NET }),
      ]);
    }));
});
