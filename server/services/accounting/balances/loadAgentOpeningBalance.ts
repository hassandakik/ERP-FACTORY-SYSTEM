import { eq, and } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";
import { HttpError } from "../../../lib/httpError";
import { getPartyBalance } from "./ledgerBalanceEngine";
import { loadCustomerNotInLedger } from "./customerLedgerStatement";
import { getCustomerByLedgerId } from "../../../lib/factoryCustomerLedger";
import { projectCustomerStatementLines } from "../../factory/heldUnfinalizedCustomerCharges";
import { bankAccounts, customers, employees, fixedAssets, ledgerAccounts, voucherEntries } from "@shared/schema";

/** Shared opening calculation for both ordinary and snapshot statements. */
export async function loadAgentOpeningBalance(
  companyId: number,
  accountType: string,
  accountId: number,
  endDate?: string
): Promise<{ balance: number; notInLedgerBefore?: string }> {
  const typeToColumn: Record<string, PgColumn> = {
    ledger: voucherEntries.ledgerAccountId,
    bank: voucherEntries.bankAccountId,
    "fixed-asset": voucherEntries.fixedAssetId,
    supplier: voucherEntries.supplierId,
    employee: voucherEntries.employeeId,
    customer: voucherEntries.customerId,
  };
  const entryColumn = typeToColumn[accountType];
  if (!entryColumn) throw new HttpError(400, "Unknown account type");

  // A customer, or a ledger account a customer owns, opens at the balance
  // engine's period opening: the customer's opening plus the lines the
  // engine attributes to it before endDate (effective-date basis). Amounts
  // not yet in the ledger before endDate are reported separately.
  const resolveCustomerOwner = async () => {
    let customerOwnerId: number | null = null;
    if (accountType === "customer" || accountType === "ledger") {
      if (accountType === "customer") {
        const [cust] = await db
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.id, accountId), eq(customers.companyId, companyId)));
        if (!cust) throw new HttpError(404, "Account not found");
        customerOwnerId = cust.id;
      } else {
        const [acct] = await db
          .select({ id: ledgerAccounts.id })
          .from(ledgerAccounts)
          .where(and(eq(ledgerAccounts.id, accountId), eq(ledgerAccounts.companyId, companyId)));
        if (!acct) throw new HttpError(404, "Account not found");
        const owner = await getCustomerByLedgerId(accountId);
        if (owner && owner.companyId === companyId) customerOwnerId = owner.id;
      }
    }
    return customerOwnerId;
  };
  const customerOwnerId = await resolveCustomerOwner();
  if (customerOwnerId !== null) {
    const window = { companyId, customerId: customerOwnerId, from: endDate ?? null, to: null };
    const [party, notInLedger] = await Promise.all([
      getPartyBalance(db, { companyId, kind: "customer", id: customerOwnerId, from: endDate ?? null }),
      loadCustomerNotInLedger(db, window),
    ]);
    const held = endDate ? await projectCustomerStatementLines(companyId, customerOwnerId, [], endDate, null) : null;
    return {
      balance: toMoney(party?.opening)
        .minus(held?.heldBefore ?? 0)
        .toNumber(),
      notInLedgerBefore: endDate ? notInLedger.prePeriodTotal : "0.00",
    };
  }

  if (accountType === "supplier") {
    // The balance engine's period opening (wave 13): the supplier's opening
    // with its side, counted in the supplier's own company only, plus the
    // lines the engine attributes to it before endDate. Cr positive.
    const party = await getPartyBalance(db, { companyId, kind: "supplier", id: accountId, from: endDate ?? null });
    return { balance: toMoney(party?.opening).negated().toNumber() };
  }

  // Every other family opens at the balance engine's period opening (wave
  // 17 A), Dr positive: the master's opening with its side (a sideless
  // ledger opening takes its type's usual side, it was Dr), plus the lines
  // the engine attributes to it before endDate, in this company's vouchers,
  // by COALESCE(effective_date, voucher_date). Line ownership is the
  // engine's (ledger > bank > fixed asset > employee): a line naming both a
  // ledger account and a bank is the ledger account's, so it is no longer
  // counted on the bank as well.
  const engineKind = ({ ledger: "ledger", bank: "bank", "fixed-asset": "fixedAsset", employee: "employee" } as const)[
    accountType as "ledger" | "bank" | "fixed-asset" | "employee"
  ];
  if (!engineKind) return { balance: 0 };
  const masterTable = {
    ledger: { table: ledgerAccounts, id: ledgerAccounts.id, company: ledgerAccounts.companyId },
    bank: { table: bankAccounts, id: bankAccounts.id, company: bankAccounts.companyId },
    fixedAsset: { table: fixedAssets, id: fixedAssets.id, company: fixedAssets.companyId },
    employee: { table: employees, id: employees.id, company: employees.companyId },
  }[engineKind];
  const [master] = await db
    .select({ id: masterTable.id })
    .from(masterTable.table)
    .where(and(eq(masterTable.id, accountId), eq(masterTable.company, companyId)));
  if (!master) throw new HttpError(404, "Account not found");
  const party = await getPartyBalance(db, { companyId, kind: engineKind, id: accountId, from: endDate ?? null });
  const balance = toMoney(party?.opening);

  return { balance: balance.toNumber() };
}
