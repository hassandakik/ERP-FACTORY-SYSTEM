// Extracted from ./accountTransactionRoutes.ts
import { flagFutureDated, serverBusinessDate } from "../../services/helpers/statementWindow";
import { presentAccountMigrationStatementRow } from "../../lib/accountMigrationStatementNarration";
import { summarizeAccountStatementCurrency } from "../../services/accounting/account/accountStatementCurrency";

/**
 * The statement body. Lines dated after the server's business date are
 * flagged `futureDated` (wave 17 A); `endDate` is null when the statement
 * lists everything posted.
 */
export function statementResponse(transactions: unknown[], fields: Record<string, unknown>) {
  const businessDate = serverBusinessDate();
  const flagged = flagFutureDated(transactions, businessDate);
  return {
    transactions: flagged.rows.map(presentAccountMigrationStatementRow),
    currencySummary: summarizeAccountStatementCurrency(flagged.rows),
    ...fields,
    endDate: fields.endDate ?? null,
    businessDate,
    futureDatedCount: flagged.futureDatedCount,
  };
}
