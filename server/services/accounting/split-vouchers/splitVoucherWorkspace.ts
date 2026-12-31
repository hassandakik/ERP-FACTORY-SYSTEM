import { and, eq, isNull } from "drizzle-orm";
import { bankAccounts, ledgerAccounts } from "@shared/schema";
import { db } from "../../../db";
import { companyBusinessDate } from "../companyBusinessDate";
import { ledgerPostingLeafCondition } from "../postableLedgerAccountPolicy";
import { defaultGeneralPrepaidAccountId } from "../system-accounts/prepaidExpenseSystemAccount";
import { listSplitVoucherPlans } from "./splitVoucherPlans";

export async function loadSplitWorkspace(companyId: number) {
  const [plans, ledgers, banks, today] = await Promise.all([
    listSplitVoucherPlans(companyId),
    db
      .select({
        id: ledgerAccounts.id,
        name: ledgerAccounts.name,
        code: ledgerAccounts.code,
        accountType: ledgerAccounts.accountType,
        subType: ledgerAccounts.subType,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt),
          ledgerPostingLeafCondition(companyId)
        )
      ),
    db
      .select({ id: bankAccounts.id, name: bankAccounts.name, code: bankAccounts.code })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.active, true), isNull(bankAccounts.deletedAt))),
    companyBusinessDate(companyId),
  ]);
  return { plans, ledgers, banks, today, defaultPrepaidAccountId: defaultGeneralPrepaidAccountId(ledgers) };
}
