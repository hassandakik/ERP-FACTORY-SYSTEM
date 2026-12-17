import { and, eq, inArray, isNull } from "drizzle-orm";
import { companies, ledgerAccounts, bankAccounts } from "@shared/schema";
import { db } from "../../db";
import { ledgerPostingLeafCondition } from "../accounting/postableLedgerAccountPolicy";

export interface PropertiesReceiptAccounts {
  companyId: number;
  receivableLedgerId: number;
  paymentAccountId: number;
  paymentAccountType: "ledger" | "bank";
}

/**
 * True when the active company is an active Properties company, the receivable
 * is an active postable non-cash/bank ledger, and the payment account is an
 * active postable Cash ledger or an active bank account of the same company.
 */
export async function propertiesReceiptAccountsAreValid(input: PropertiesReceiptAccounts): Promise<boolean> {
  const { companyId, receivableLedgerId: target, paymentAccountId: cash, paymentAccountType } = input;
  const [company] = await db
    .select({ type: companies.companyType })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (company?.type !== "properties") return false;

  const ledgers = await db
    .select({ id: ledgerAccounts.id, type: ledgerAccounts.accountType })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        ledgerPostingLeafCondition(companyId),
        inArray(ledgerAccounts.id, paymentAccountType === "ledger" ? [target, cash] : [target])
      )
    );
  const receivable = ledgers.find((row) => row.id === target);
  if (!receivable || ["Cash", "Bank"].includes(receivable.type)) return false;
  if (paymentAccountType === "ledger") {
    return ledgers.some((row) => row.id === cash && row.type === "Cash");
  }
  const [bank] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, companyId),
        eq(bankAccounts.id, cash),
        eq(bankAccounts.active, true),
        isNull(bankAccounts.deletedAt)
      )
    )
    .limit(1);
  return Boolean(bank);
}
