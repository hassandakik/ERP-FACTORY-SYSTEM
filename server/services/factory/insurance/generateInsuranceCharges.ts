import { db } from "../../../db";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { infrastructurePostingIdentity } from "../../accounting/infrastructureVoucherIdentity";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import type { Decimal } from "decimal.js";

interface GenerateInsuranceChargesInput {
  companyId: number;
  voucherNumber: string;
  narration: string;
  periodStart: string;
  totalAmount: Decimal;
  expenseAccount: { id: number };
  memberLedgers: { ledgerId: number; amount: Decimal }[];
  year: number;
  month: number;
  requestUserId: string | undefined;
  requestUsername: string | undefined;
}

export function generateInsuranceCharges({
  companyId,
  voucherNumber,
  narration,
  periodStart,
  totalAmount,
  expenseAccount,
  memberLedgers,
  year,
  month,
  requestUserId,
  requestUsername,
}: GenerateInsuranceChargesInput) {
  return db.transaction((tx) =>
    postBalancedVoucherTx(
      tx,
      {
        voucher: {
          companyId,
          voucherNumber,
          voucherType: "Journal",
          description: narration,
          voucherDate: periodStart,
          totalAmount: totalAmount.toFixed(2),
          sourceModule: "ERP",
        },
        entries: [
          {
            ledgerAccountId: expenseAccount.id,
            debitAmount: "0",
            creditAmount: totalAmount.toFixed(2),
            narration,
          },
          ...memberLedgers.map((member) => ({
            ledgerAccountId: member.ledgerId,
            debitAmount: member.amount.toFixed(2),
            creditAmount: "0",
            narration,
          })),
        ],
        source: infrastructurePostingIdentity(
          "factory-insurance",
          `${companyId}:${year}:${String(month).padStart(2, "0")}`,
          "monthly-journal"
        ),
        actor: {
          userId: requestUserId ?? null,
          username: requestUsername ?? null,
          reason: "Generate monthly insurance journal",
        },
      },
      createDatabasePostingDependencies()
    )
  );
}
