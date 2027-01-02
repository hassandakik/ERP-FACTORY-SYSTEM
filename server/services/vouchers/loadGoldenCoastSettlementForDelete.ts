// Extracted from ./goldenCoastPosSettlementDeleteRoute.ts
import { and, eq, ilike } from "drizzle-orm";
import { accountingPostingRequests } from "@shared/schema";
import { db } from "../../db";

export const GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE = "golden-coast-pos-settlement";

export type SettlementRole = "payable_reclass" | "gc_cash_transfer" | "hadi_cash_receipt";

export type SettlementPhase = "posting" | "reversal";

export type ParsedSettlementSource = {
  clientSaleId: string;
  digest: string;
  role: SettlementRole;
  phase: SettlementPhase;
  revision: string;
  reversalRevision: number | null;
};

/**
 * Parse from the right because clientSaleId is caller supplied and may itself
 * contain colons. Normal settlement markers end in:
 *   <digest>:<create|editN|reoffloadN>:<role>
 * while edit reversals end in:
 *   <digest>:reversal:<N>:<role>
 */
export function parseSettlementSourceId(sourceId: string): ParsedSettlementSource | null {
  const parts = sourceId.split(":");
  if (parts.length < 4) return null;

  const role = parts[parts.length - 1] as SettlementRole;
  if (!["payable_reclass", "gc_cash_transfer", "hadi_cash_receipt"].includes(role)) return null;

  if (parts.length >= 5 && parts[parts.length - 3] === "reversal") {
    const reversalRevision = Number(parts[parts.length - 2]);
    const digest = parts[parts.length - 4]?.trim();
    const clientSaleId = parts
      .slice(0, parts.length - 4)
      .join(":")
      .trim();
    if (!clientSaleId || !digest || !Number.isInteger(reversalRevision) || reversalRevision <= 0) return null;
    return {
      clientSaleId,
      digest,
      role,
      phase: "reversal",
      revision: `reversal${reversalRevision}`,
      reversalRevision,
    };
  }

  const revision = parts[parts.length - 2]?.trim() || "";
  const digest = parts[parts.length - 3]?.trim();
  const clientSaleId = parts
    .slice(0, parts.length - 3)
    .join(":")
    .trim();
  if (!clientSaleId || !digest || !/^(?:create|edit\d+|reoffload\d+)$/.test(revision)) return null;
  return { clientSaleId, digest, role, phase: "posting", revision, reversalRevision: null };
}

export function isCashTransferRole(role: SettlementRole): boolean {
  return role === "gc_cash_transfer" || role === "hadi_cash_receipt";
}

export function postingRevisionRank(revision: string): number | null {
  if (revision === "create") return 0;
  const match = /^edit(\d+)$/.exec(revision);
  if (!match) return null;
  const rank = Number(match[1]);
  return Number.isInteger(rank) && rank > 0 ? rank : null;
}

/**
 * A POS edit leaves the previous cash pair plus the reversal that cancels it.
 * If an admin removes an old Daybook cash journal, remove that logical pair and
 * its cancelling reversal together. This keeps the newer rebuilt settlement
 * intact instead of deleting every cash marker for the sale.
 */
export function isSameManualCashLifecycle(
  selected: ParsedSettlementSource,
  candidate: ParsedSettlementSource
): boolean {
  if (candidate.clientSaleId !== selected.clientSaleId || !isCashTransferRole(candidate.role)) return false;

  if (selected.phase === "posting") {
    const rank = postingRevisionRank(selected.revision);
    if (rank === null) return false;
    if (candidate.phase === "posting") {
      return candidate.revision === selected.revision && candidate.digest === selected.digest;
    }
    return candidate.reversalRevision === rank + 1;
  }

  const reversalRevision = selected.reversalRevision;
  if (!reversalRevision) return false;
  if (candidate.phase === "reversal") return candidate.reversalRevision === reversalRevision;
  const postingRevision = reversalRevision === 1 ? "create" : `edit${reversalRevision - 1}`;
  return candidate.revision === postingRevision;
}

export async function loadGoldenCoastSettlementForDelete(
  clientSaleId: string,
  manualCashTransferDelete: boolean,
  anchor: ParsedSettlementSource,
  companyId: number
) {
  // Load the complete sale lifecycle under the request's authorized company
  // scope. Normal cash pairs share a digest, but edit reversals deliberately
  // do not, so reversal pairing must use revision + complementary cash role.
  const lifecycleRowsRaw = await db
    .select({
      id: accountingPostingRequests.id,
      companyId: accountingPostingRequests.companyId,
      voucherId: accountingPostingRequests.voucherId,
      sourceId: accountingPostingRequests.sourceId,
    })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.sourceType, GOLDEN_COAST_POS_SETTLEMENT_SOURCE_TYPE),
        ilike(accountingPostingRequests.sourceId, `${clientSaleId}:%`)
      )
    );
  const lifecycleRows = lifecycleRowsRaw
    .map((row) => ({
      id: Number(row.id),
      companyId: Number(row.companyId),
      voucherId: Number(row.voucherId),
      sourceId: String(row.sourceId),
      parsed: parseSettlementSourceId(String(row.sourceId)),
    }))
    .filter((row) => row.parsed?.clientSaleId === clientSaleId);

  const relevantLifecycleRows = manualCashTransferDelete
    ? lifecycleRows.filter((row) => row.parsed && isSameManualCashLifecycle(anchor, row.parsed))
    : lifecycleRows;
  const pairCompanyIds = [...new Set(relevantLifecycleRows.map((row) => row.companyId))];
  if (!pairCompanyIds.includes(companyId)) pairCompanyIds.push(companyId);

  // A manual cash transfer is always a two-company posting. Refuse a
  // half-delete if the counterpart cannot be reached. Source-sale deletion
  // may legitimately have only one company left after its cash pair was
  // already removed, in which case any surviving local payable marker is
  // still cleaned up.
  if (manualCashTransferDelete && pairCompanyIds.length < 2) {
    throw new Error("Access denied: Voucher belongs to a different company");
  }
  return { pairCompanyIds };
}
