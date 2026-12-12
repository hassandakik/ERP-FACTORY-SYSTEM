// Extracted from ./voucherRetirement.ts
import { FX_AGENT_VOUCHER_LOCKED_MESSAGE } from "../shared/fxAgentVoucherLock";
import { FACTORY_WALLET_REVALUATION_RATE_WORKFLOW_ONLY } from "../automaticFxVoucherGuard";
import type { RetirementPgClient } from "./voucherRetirementHelpers";

/** Raw-pg retirement flows must obey the same FX wallet and revaluation journal locks. */
export async function assertNoFxOwnedVouchersWithClient(
  client: RetirementPgClient,
  foundIds: number[],
  ids: number[]
): Promise<void> {
  const walletTable = await client.query<{ name: string | null }>(
    "SELECT to_regclass('factory_fx_agent_wallet_operations')::text AS name",
    []
  );
  if (walletTable.rows[0]?.name && foundIds.length) {
    const walletSettlement = await client.query<{ id: number }>(
      "SELECT id FROM factory_fx_agent_wallet_operations WHERE voucher_id = ANY($1::int[]) LIMIT 1",
      [foundIds]
    );
    if (walletSettlement.rows.length) throw new Error(FX_AGENT_VOUCHER_LOCKED_MESSAGE);
  }
  const fxOwned = await client.query<{ id: number }>(
    `SELECT id FROM accounting_posting_requests
      WHERE voucher_id = ANY($1::int[]) AND source_type = 'factory-fx-wallet-revaluation' LIMIT 1`,
    [ids]
  );
  if (fxOwned.rows.length) throw new Error(FACTORY_WALLET_REVALUATION_RATE_WORKFLOW_ONLY);
}
