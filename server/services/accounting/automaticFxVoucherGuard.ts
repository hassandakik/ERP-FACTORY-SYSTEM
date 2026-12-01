/** Stable source-identity check, not a voucher-description/name heuristic. */
import { sql } from "drizzle-orm";
import { resultRows } from "../../lib/queryResult";
import type { DbTransaction } from "../../db";

export const FACTORY_WALLET_REVALUATION_FX_SETTINGS_ONLY =
  "Factory wallet revaluation journals are managed by FX Settings";
export const FACTORY_WALLET_REVALUATION_RATE_WORKFLOW_ONLY =
  "Factory wallet revaluation journals can only be replaced by their rate workflow";

export async function isAutomaticFxRevaluationVoucherTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number
): Promise<boolean> {
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(voucherId) || voucherId <= 0) {
    throw new Error("A positive company and voucher ID are required");
  }
  const rows = resultRows<{ id: number }>(
    await tx.execute(sql`
    SELECT id FROM accounting_posting_requests
     WHERE company_id = ${companyId}
       AND voucher_id = ${voucherId}
       AND source_type IN ('fx-unrealized-revaluation', 'factory-fx-wallet-revaluation')
     LIMIT 1
  `)
  );
  return rows.length > 0;
}

/** Factory wallet revaluations are owned only by their rate/settlement workflow. */
export async function factoryWalletRevaluationSourceIdTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number
): Promise<string | null> {
  const rows = resultRows<{ source_id: string }>(
    await tx.execute(sql`
    SELECT source_id FROM accounting_posting_requests
    WHERE company_id = ${companyId} AND voucher_id = ${voucherId}
      AND source_type = 'factory-fx-wallet-revaluation'
    LIMIT 1
  `)
  );
  return rows[0]?.source_id ?? null;
}
