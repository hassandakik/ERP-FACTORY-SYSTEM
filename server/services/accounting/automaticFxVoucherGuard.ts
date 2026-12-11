/** Stable source-identity check, not a voucher-description/name heuristic. */
import { sql } from "drizzle-orm";
import { resultRows } from "../../lib/queryResult";
import type { DbTransaction } from "../../db";
import { FX_AGENT_VOUCHER_LOCKED_MESSAGE, isFxAgentSettlementVoucherTx } from "./shared/fxAgentVoucherLock";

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

/** Deleting a voucher must leave FX wallet revaluations and FX agent settlements to their own workflows. */
export async function assertFxSourceVoucherDeletableTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number
): Promise<void> {
  if (await factoryWalletRevaluationSourceIdTx(tx, companyId, voucherId)) {
    throw new Error(FACTORY_WALLET_REVALUATION_FX_SETTINGS_ONLY);
  }
  if (await isFxAgentSettlementVoucherTx(tx, companyId, [voucherId])) {
    throw new Error(FX_AGENT_VOUCHER_LOCKED_MESSAGE);
  }
}

/** Only the rate workflow, naming its own source, may retire a wallet revaluation journal. */
export async function assertWalletRevaluationRetirementTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number,
  ownSourceId: string | undefined
): Promise<void> {
  const fxSource = await factoryWalletRevaluationSourceIdTx(tx, companyId, voucherId);
  if ((fxSource || ownSourceId) && fxSource !== ownSourceId) {
    throw new Error(FACTORY_WALLET_REVALUATION_RATE_WORKFLOW_ONLY);
  }
}
