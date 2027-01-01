import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { db } from "../../db";
import { findOrCreateLedgerAccount } from "../../routes/rental/shared";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { propertyMonthlyLedger } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { Decimal } from "decimal.js";
import type { PostingActor } from "../accounting";

interface ReverseRentAccrualInput {
  companyId: number;
  shopExpenseAccountName: string;
  row: { month: number; year: number; unitId: number };
  unit: { unitType: string; unitNumber: string };
  amount: Decimal;
  rowId: number;
  accrualVoucherId: number;
  postingActor: PostingActor;
}

export function reverseRentAccrual({
  companyId,
  shopExpenseAccountName,
  row,
  unit,
  amount,
  rowId,
  accrualVoucherId,
  postingActor,
}: ReverseRentAccrualInput) {
  return db.transaction(async (tx) => {
    const liabilityAccountId = await findOrCreateLedgerAccount(
      tx,
      companyId,
      "Accrued Rent Payable",
      "Liability",
      "ACCR-RENT-PAY"
    );
    const expenseAccountId = await findOrCreateLedgerAccount(
      tx,
      companyId,
      shopExpenseAccountName,
      "Indirect Expense",
      "SHOP-RENT-EXP"
    );

    const monthStr = `${String(row.month).padStart(2, "0")}/${row.year}`;
    const unitLabel = `unit${row.unitId}${unit.unitNumber ? `-${unit.unitNumber}` : ""}`;
    const narration = `Accrual reversal - ${unitLabel} - ${monthStr}`;

    // Mirror image of the original accrual:
    //   Original:  Dr Rent Expense  /  Cr Accrued Rent Payable
    //   Reversal:  Dr Accrued Rent Payable  /  Cr Rent Expense
    const { voucher: v } = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: await companyBusinessDate(companyId, tx),
      description: narration,
      lines: [
        { ledgerAccountId: liabilityAccountId, debit: amount, narration },
        { ledgerAccountId: expenseAccountId, credit: amount, narration },
      ],
      // One reversal per accrual voucher of the row.
      source: { type: "rental-accrual-reversal", id: `${rowId}:${accrualVoucherId}` },
      actor: postingActor,
    });

    // Clear the stamp — month is now clean and eligible to be re-accrued
    await tx.update(propertyMonthlyLedger).set({ accrualVoucherId: null }).where(eq(propertyMonthlyLedger.id, rowId));

    return v.id;
  });
}
