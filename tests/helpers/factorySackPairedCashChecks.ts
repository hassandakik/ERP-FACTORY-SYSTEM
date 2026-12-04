import { assertStoredPairedCashOwnershipTx } from "../../server/services/retail/sackPairedCashPostingGuard";
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { FactoryWorld } from "./rolledBackFactoryApp";
import { db } from "../../server/db";
import { companyBusinessDate } from "../../server/services/accounting/companyBusinessDate";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../server/services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../../server/services/security/companyRequestRuntimeContext";
import {
  confirmFactorySackPayment,
  reverseFactorySackPayment,
} from "../../server/services/retail/factorySackSettlement";
import { readFactorySackTripForIntake } from "../../server/services/retail/readFactorySackTripReconciliation";
import { postErpVoucherTx } from "../../server/services/accounting/erpVoucherPosting";

export async function checkPairedSackCash(
  w: FactoryWorld,
  retailCompanyId: number,
  sackId: number,
  supplierId: number,
  payable: string,
) {
  const flag = process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED;
  const run = <T>(work: () => Promise<T>) =>
    runWithCompanyRequestRuntimeContext(
      {
        userId: w.userId,
        companyId: retailCompanyId,
        authorizedCompanyIds: [w.companyId],
        role: "Owner",
        method: "POST",
        path: "/test/retail-sack-cash",
        developerBypass: false,
      },
      () =>
        runWithDatabaseScopeRuntimeContext(
          createTenantDatabaseScope(
            retailCompanyId,
            [w.companyId],
            "authorized-companies",
          ),
          work,
        ),
    );
  const cash = (companyId: number) =>
    w.one(
      "INSERT INTO ledger_accounts (company_id,code,name,account_type) VALUES($1,$2,'USD cash','Cash') RETURNING id",
      [companyId, w.tag + "CSH"],
    );
  const factoryCash = await cash(w.companyId),
    retailCash = await cash(retailCompanyId);
  const date = await db.transaction((tx) =>
    companyBusinessDate(retailCompanyId, tx),
  );
  const input = {
    requestKey: randomUUID(),
    paymentDate: date,
    amount: "40.15",
    transferReference: "TRANSFER-0003",
    confirmationEvidence: "Both transfers cleared on bank statements",
    factoryCash: { type: "cash", id: factoryCash },
    retailCash: { type: "cash", id: retailCash },
    allocations: [{ receiptId: sackId, amount: "40.15" }],
    confirmFactoryReceipt: true,
    confirmRetailPayment: true,
  };
  const confirm = (body: unknown) =>
    run(() => confirmFactorySackPayment(retailCompanyId, sackId, body));
  const review = () =>
    run(() => readFactorySackTripForIntake(retailCompanyId, sackId));
  let failTrigger = false;
  try {
    process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED = "true";
    await expect(confirm(input)).rejects.toThrow(/both companies/);
    await w.q(
      "UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id IN ($2,$3)",
      [w.userId, w.companyId, retailCompanyId],
    );
    await expect(
      confirm({
        ...input,
        allocations: [{ receiptId: sackId + 999999, amount: "40.15" }],
      }),
    ).rejects.toThrow(/another trip/);
    // A downstream posting failure is deliberately injected inside this rolled-back
    // fixture to verify that neither the first journal nor its cash evidence survives.
    await w.q(`CREATE FUNCTION pg_temp.refuse_second_sack_leg() RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN IF NEW.company_id=${retailCompanyId} AND NEW.voucher_number LIKE 'RETAIL-SACK-CASH-R-%' THEN RAISE EXCEPTION 'fixture second cash leg refused'; END IF; RETURN NEW; END; $body$`);
    await w.q(
      "CREATE TRIGGER test_refuse_sack_second_leg BEFORE INSERT ON vouchers FOR EACH ROW EXECUTE FUNCTION pg_temp.refuse_second_sack_leg()",
    );
    failTrigger = true;
    await expect(confirm(input)).rejects.toThrow();
    expect(
      await w.q(
        "SELECT id FROM vouchers WHERE company_id IN ($1,$2) AND voucher_number LIKE 'RETAIL-SACK-CASH-%'",
        [w.companyId, retailCompanyId],
      ),
    ).toHaveLength(0);
    expect(
      await w.q(
        "SELECT id FROM retail_stock_operations WHERE company_id=$1 AND operation_type='sack_cash_payment'",
        [retailCompanyId],
      ),
    ).toHaveLength(0);
    await w.q("DROP TRIGGER test_refuse_sack_second_leg ON vouchers");
    failTrigger = false;
    const posted = await confirm(input);
    expect(posted.replayed).toBe(false);
    expect(await confirm(input)).toEqual({ ...posted, replayed: true });
    await expect(
      confirm({ ...input, requestKey: randomUUID() }),
    ).rejects.toThrow(/reference already/);
    await expect(
      confirm({
        ...input,
        amount: "40.16",
        allocations: [{ receiptId: sackId, amount: "40.16" }],
      }),
    ).rejects.toThrow(/conflicts/);
    await expect(review()).resolves.toMatchObject({
      settlementReconciled: true,
      settlement: {
        paid: "40.15",
        retailOutstanding: (Number(payable) - 40.15).toFixed(2),
        factoryOutstanding: (Number(payable) - 40.15).toFixed(2),
      },
    });
    const generic = () =>
      run(() =>
        db.transaction((tx) =>
          postErpVoucherTx(tx, {
            companyId: retailCompanyId,
            voucherType: "Payment",
            voucherDate: date,
            source: { type: "test-ordinary-cash-payment", id: w.tag },
            actor: { userId: w.userId, reason: "Check generic payment guard" },
            lines: [
              { supplierId, debit: "1.00" },
              { ledgerAccountId: retailCash, credit: "1.00" },
            ],
          }),
        ),
      );
    await expect(generic()).rejects.toThrow(/paired payment workflow/);
    await expect(
      run(() =>
        db.transaction((tx) =>
          assertStoredPairedCashOwnershipTx(
            tx,
            retailCompanyId,
            posted.retailVoucherId,
            true,
          ),
        ),
      ),
    ).rejects.toThrow(/paired payment workflow/);
    process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED = "false";
    await expect(generic()).rejects.toThrow(/paired payment workflow/);
    process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED = "true";
    const reverseInput = {
      requestKey: randomUUID(),
      reversalDate: date,
      reason: "Original transfer returned by both banks",
      confirmFactoryReversal: true,
      confirmRetailReversal: true,
    };
    const reverse = (body: unknown) =>
      run(() =>
        reverseFactorySackPayment(
          retailCompanyId,
          sackId,
          posted.paymentId,
          body,
        ),
      );
    const reversed = await reverse(reverseInput);
    expect(await reverse(reverseInput)).toEqual({
      ...reversed,
      replayed: true,
    });
    await expect(
      reverse({ ...reverseInput, requestKey: randomUUID() }),
    ).rejects.toThrow(/already reversed/);
    expect(
      await w.q(
        "SELECT id FROM vouchers WHERE (id=$1 AND reversal_of_voucher_id=$2) OR (id=$3 AND reversal_of_voucher_id=$4)",
        [
          reversed.factoryVoucherId,
          posted.factoryVoucherId,
          reversed.retailVoucherId,
          posted.retailVoucherId,
        ],
      ),
    ).toHaveLength(2);
    await expect(review()).resolves.toMatchObject({
      settlementReconciled: true,
      settlement: {
        paid: "0.00",
        retailOutstanding: payable,
        factoryOutstanding: payable,
        remainingByReceipt: { [sackId]: payable },
        payments: [{ paymentId: posted.paymentId, reversed: true }],
      },
    });
    const fullPayment = {
      ...input,
      requestKey: randomUUID(),
      transferReference: "TRANSFER-FINAL",
      amount: payable,
      allocations: [{ receiptId: sackId, amount: payable }],
    };
    const settled = await confirm(fullPayment);
    expect(settled.replayed).toBe(false);
    expect(await confirm(fullPayment)).toEqual({ ...settled, replayed: true });
    await expect(review()).resolves.toMatchObject({
      settlementReconciled: true,
      settlement: { paid: payable, retailOutstanding: "0.00", factoryOutstanding: "0.00" },
    });
    const [supplierLedger] = await w.q<{ balance: string }>(
      `SELECT COALESCE(SUM(e.credit_amount - e.debit_amount), 0)::text AS balance
       FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id AND v.company_id=e.company_id
       WHERE v.company_id=$1 AND e.supplier_id=$2 AND v.deleted_at IS NULL AND NOT COALESCE(v.optional, false)`,
      [retailCompanyId, supplierId],
    );
    expect(Number(supplierLedger.balance)).toBe(0);
  } finally {
    if (failTrigger)
      await w.q(
        "DROP TRIGGER IF EXISTS test_refuse_sack_second_leg ON vouchers",
      );
    await w.q(
      "UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id IN ($2,$3)",
      [w.userId, w.companyId, retailCompanyId],
    );
    if (flag === undefined)
      delete process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED;
    else process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED = flag;
  }
}
