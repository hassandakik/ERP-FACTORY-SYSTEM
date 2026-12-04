import { db } from "../../db";
import { getAccountNetBalance, type AccountLike, type AccountBalance } from "../../netPositionHelper";
import { roundCents, sumMoney } from "../../lib/money";

/**
 * Retail's stock is not in the ERP location-inventory table. For the live
 * management report use the same cost valuation as Retail reconciliation.
 * For earlier dates use the actual dated inventory ledger balances, never
 * today's stock. Before the Retail inventory opening, historical stock that
 * was not journalled cannot be reconstructed reliably from these balances.
 * The caller removes these account IDs before classification so both sources
 * cannot count the same stock (including custom location inventory accounts).
 */
export async function readRetailNetPositionStock(
  companyId: number,
  companyType: string | null | undefined,
  toDate: string | null | undefined,
  accounts: AccountLike[],
  balances: Map<number, AccountBalance>
): Promise<{ accountIds: Set<number>; value: number } | null> {
  if (companyType !== "retail") return null;
  const { retailInventoryAccountIds, retailStockSubLedgerValue } = await import("./planRetailInventoryOpeningTx");
  const accountIds = new Set(await retailInventoryAccountIds(db, companyId));
  const pendingAccountIds = new Set<number>();
  for (const account of accounts) {
    const code = (account.code || "").trim().toUpperCase();
    if (code === "RETAIL-INVENTORY") accountIds.add(account.id);
    if (code === "RETAIL-PENDING-SACK") {
      accountIds.add(account.id);
      pendingAccountIds.add(account.id);
    }
  }
  if (toDate) {
    const { companyBusinessDate } = await import("../accounting/companyBusinessDate");
    if (toDate !== (await companyBusinessDate(companyId))) {
      const value = sumMoney(
        accounts
          .filter((account) => accountIds.has(account.id))
          .map((account) => getAccountNetBalance(account, balances))
      );
      return { accountIds, value: roundCents(value) };
    }
  }
  const stock = await retailStockSubLedgerValue(db, companyId);
  // Pending sacks have not yet created variant inventory. Their asset is
  // therefore read from the booked account, not from current item quantities.
  // The caller excludes those account IDs, so the asset appears exactly once.
  const pending = sumMoney(
    accounts
      .filter((account) => pendingAccountIds.has(account.id))
      .map((account) => getAccountNetBalance(account, balances))
  );
  return { accountIds, value: roundCents(stock.value.plus(pending)) };
}
