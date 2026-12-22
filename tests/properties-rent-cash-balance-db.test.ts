import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { runInCompanyPostingScope } from "../server/services/accounting/scheduledPostingScope";
import { readPropertiesRentCashBalance } from "../server/services/accounting/balances/propertiesRentCashBalance";

describe("live Properties rent + cash KPI", () => {
  it("matches posted rent income once, independent of transfers, guarantees and unposted activity", async () => {
    await withFactoryWorld(async (w) => {
      const account = (code: string, type: string) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, active)
           VALUES ($1, $2, $3, $4, true) RETURNING id`,
          [w.companyId, code, code, type]
        );
      const withdrawalId = await account("WITHDRAWAL", "Cash");
      const aliCashId = await account("ALI-CASH", "Cash");
      const depositId = await account("TENANT-DEPOSIT", "Liability");
      const otherCash = await account("OTHER-CASH", "Cash");
      const otherLiability = await account("OTHER-LIABILITY", "Liability");
      const income = await account("RENT-INCOME", "Income");
      const unitId = await w.one(
        `INSERT INTO property_units (company_id, module, unit_type, unit_number, location_group, active)
         VALUES ($1, 'PROPERTIES', 'WAREHOUSE', 'W1', 'Block', true) RETURNING id`,
        [w.companyId]
      );
      const contractId = await w.one(
        `INSERT INTO property_contracts (company_id, module, unit_id, tenant_name, rental_amount, start_date, status, currency)
         VALUES ($1, 'PROPERTIES', $2, 'Tenant', 250, '2026-01-01', 'ACTIVE', 'USD') RETURNING id`,
        [w.companyId, unitId]
      );
      let sequence = 0;
      const voucher = async (
        debit: number,
        credit: number,
        amount: number,
        date = "2026-11-10",
        flags: { optional?: boolean; deleted?: boolean; number?: string } = {}
      ) => {
        const id = await w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional, deleted_at, currency)
           VALUES ($1, $2, 'Journal', $3::date, $4, $5, CASE WHEN $6::boolean THEN now() ELSE NULL END, 'USD') RETURNING id`,
          [
            w.companyId,
            flags.number ?? `KPI-${++sequence}`,
            date,
            amount,
            flags.optional ?? false,
            flags.deleted ?? false,
          ]
        );
        await w.q(
          `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount)
           VALUES ($1, $2, $3, $5, 0), ($1, $2, $4, 0, $5)`,
          [w.companyId, id, debit, credit, amount]
        );
        return id;
      };
      const payment = async (
        accountId: number,
        amount: number,
        voucherId: number | null,
        status = "POSTED",
        month = 11
      ) => {
        await w.q(
          `INSERT INTO property_payments (company_id, module, contract_id, unit_id, cash_account_id, amount,
             payment_date, for_year, for_month, currency, posting_status, voucher_id)
           VALUES ($1, 'PROPERTIES', $2, $3, $4, $5, '2026-11-10', 2026, $6, 'USD', $7, $8)`,
          [w.companyId, contractId, unitId, accountId, amount, month, status, voucherId]
        );
      };

      await voucher(withdrawalId, income, 10000, "2026-10-20");
      await payment(aliCashId, 200, await voucher(aliCashId, income, 200));
      const sharedVoucher = await voucher(otherCash, income, 450);
      await payment(otherCash, 200, sharedVoucher);
      await payment(otherCash, 250, sharedVoucher, "POSTED", 12);
      await payment(otherLiability, 300, await voucher(otherLiability, income, 300));
      await voucher(otherLiability, income, 1000); // posted income without a payment link still belongs to the ledger
      await voucher(withdrawalId, otherCash, 400);
      await voucher(otherCash, withdrawalId, 50);
      await payment(otherCash, 999, null, "SCHEDULED");
      await payment(otherCash, 800, await voucher(otherCash, income, 800, undefined, { optional: true }));
      await payment(otherCash, 700, await voucher(otherCash, income, 700, undefined, { deleted: true }));
      await voucher(otherCash, depositId, 100, undefined, { number: `GUAR-1-${contractId}` });
      await voucher(depositId, otherCash, 40, undefined, { number: `GUAR-REFUND-2-${contractId}` });

      const policy = { incomeId: income, withdrawalId, aliCashId, depositId, cutoff: "2026-10-26" };
      const read = () =>
        runInCompanyPostingScope(w.companyId, () => readPropertiesRentCashBalance(w.companyId, policy));
      expect(await read()).toMatchObject({
        cashReconciliation: { receivedCents: 1201000, accountedCents: 1101000, differenceCents: 100000, moneyUsedCents: 0 },
        tracked: 1055000,
        otherReceipts: 81000,
        transferOffset: -35000,
        rentAndCashBalance: 1195000,
        depositBalance: 6000,
      });
      await voucher(withdrawalId, otherCash, 100);
      expect(await read()).toMatchObject({ cashReconciliation: { differenceCents: 100000, moneyUsedCents: 0 } });
      await voucher(aliCashId, withdrawalId, 100); // internal cash transfer never counts as money used
      expect(await read()).toMatchObject({ cashReconciliation: { differenceCents: 100000, moneyUsedCents: 0 } });
      const land = await account("LAND", "Asset");
      await voucher(land, withdrawalId, 16500);
      await voucher(aliCashId, depositId, 1400);
      expect(await read()).toMatchObject({ rentAndCashBalance: 1195000, depositBalance: 146000, cashReconciliation: { differenceCents: 100000, moneyUsedCents: 1650000 } });
      await voucher(depositId, aliCashId, 100);
      expect(await read()).toMatchObject({ rentAndCashBalance: 1195000, depositBalance: 136000, cashReconciliation: { differenceCents: 100000, moneyUsedCents: 1650000 } });
      // A real posted correction changes the difference; the display is not forced to zero.
      await voucher(withdrawalId, otherLiability, 1000, "2026-10-20");
      expect(await read()).toMatchObject({ cashReconciliation: { differenceCents: 0 } });

      // Historical deposits were received and transferred before the migration.
      // Count the verified pair once, separately from the current cash accounts.
      const historicalCash = await account("HISTORICAL-CASH", "Cash");
      const destination = await account("HISTORICAL-DEST", "Liability");
      const receiptId = await voucher(historicalCash, depositId, 700, "2026-05-05");
      const transferId = await voucher(destination, historicalCash, 700, "2026-05-05");
      const pair = { receiptId, transferId, cashId: historicalCash, destinationId: destination };
      const readHistorical = (pairs = [pair]) =>
        runInCompanyPostingScope(w.companyId, () =>
          readPropertiesRentCashBalance(w.companyId, { ...policy, historicalGuaranteeTransfers: pairs }));
      expect(await read()).toMatchObject({ cashReconciliation: { historicalGuaranteesCents: 0, differenceCents: 70000 } });
      expect(await readHistorical()).toMatchObject({
        cashReconciliation: { historicalGuaranteesCents: 70000, differenceCents: 0, moneyUsedCents: 1650000 },
      });
      expect(await readHistorical([pair, pair])).toMatchObject({
        cashReconciliation: { historicalGuaranteesCents: 0, differenceCents: 70000 },
      });
      await w.q("UPDATE vouchers SET optional = true WHERE id = $1", [transferId]);
      expect(await readHistorical()).toMatchObject({
        cashReconciliation: { historicalGuaranteesCents: 0, differenceCents: 70000 },
      });
      await w.q("UPDATE vouchers SET optional = false WHERE id = $1", [transferId]);
      const migrationId = await voucher(withdrawalId, destination, 700, "2026-11-02", { number: `AM-test-${receiptId}` });
      expect(await readHistorical()).toMatchObject({
        cashReconciliation: { historicalGuaranteesCents: 0, differenceCents: 0 },
      });
      await w.q("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [migrationId]);
      const reversedId = await voucher(historicalCash, destination, 700, "2026-12-02");
      await w.q("UPDATE vouchers SET reversal_of_voucher_id = $1 WHERE id = $2", [transferId, reversedId]);
      expect(await readHistorical()).toMatchObject({
        cashReconciliation: { historicalGuaranteesCents: 0, differenceCents: 70000 },
      });
      await w.q("UPDATE vouchers SET deleted_at = now() WHERE id IN ($1, $2, $3)", [receiptId, transferId, reversedId]);

      // Renaming accounts or allocating a receipt across multiple months
      // must not change the income total. Only posted income movements do.
      await w.q("UPDATE ledger_accounts SET name = 'Renamed rent income' WHERE id = $1", [income]);
      expect((await read()).rentAndCashBalance).toBe(1195000);
      await voucher(income, otherCash, 50);
      expect((await read()).rentAndCashBalance).toBe(1190000);
      await w.q("UPDATE ledger_accounts SET opening_balance = 25, opening_balance_side = 'Cr' WHERE id = $1", [income]);
      expect((await read()).rentAndCashBalance).toBe(1192500);
      const missing = await runInCompanyPostingScope(w.companyId, () =>
        readPropertiesRentCashBalance(w.companyId, { ...policy, incomeId: depositId })
      );
      expect(missing.rentAndCashBalance).toBeNull();
      expect(missing.cashReconciliation).toBeNull();
    });
  });
});
