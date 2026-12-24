import { and, eq, inArray, isNull } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { ledgerPostingLeafCondition } from "../accounting/postableLedgerAccountPolicy";
import { rejectEdit } from "./tradeSyncLoadTradeTx";

/** Validate the selected creditor again under the source-company posting transaction. */
export async function assertSharedFreightCreditorTx(
  tx: DbTransaction,
  companyId: number,
  chargeType: string,
  accountId: number | null | undefined
) {
  if (accountId == null) return;
  if (chargeType !== "freight" || !Number.isSafeInteger(accountId) || accountId <= 0)
    rejectEdit("Select an eligible freight creditor", "IC_CHARGE_CREDITOR_INVALID", 422);
  const [account] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, accountId),
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        inArray(ledgerAccounts.accountType, ["Liability", "Current Liability", "Accounts Payable"]),
        ledgerPostingLeafCondition(companyId)
      )
    )
    .for("update");
  if (!account)
    rejectEdit(
      "Freight creditor must be an active liability account in the source company",
      "IC_CHARGE_CREDITOR_INVALID",
      422
    );
}
