import { db } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { runInCompanyPostingScope } from "../scheduledPostingScope";
import { PREPAID_EXPENSE_ACCOUNT_CODE } from "./prepaidExpenseSystemAccount";
import { ensureSystemAccounts } from "./systemAccounts";

/** Only called with the ID just returned by a successful company creation. */
export async function provisionNewCompanyPrepaidExpense(companyId: number) {
  try {
    await runInCompanyPostingScope(companyId, () =>
      db.transaction((tx) => ensureSystemAccounts(tx, companyId, [PREPAID_EXPENSE_ACCOUNT_CODE]))
    );
  } catch (error) {
    // The company is already committed. Do not report a failed company creation
    // (which could invite a duplicate retry). Boot and split creation retry the account.
    logger.error("New company prepaid expense provisioning failed", { companyId, error: getErrorMessage(error) });
  }
}
