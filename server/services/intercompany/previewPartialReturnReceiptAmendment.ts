import { and, eq, inArray } from "drizzle-orm";
import { userCompanyRoles } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db, type DbTransaction } from "../../db";
import { defined } from "@shared/defined";
import { assertTradeAccess } from "./tradeSyncHelpers";
import {
  loadTradeTx,
  isNettedIntercompanyTradeTx,
  rejectEdit,
  withTradeScope,
  type EditIdentity,
  type Trade,
} from "./tradeSyncLoadTradeTx";
import { requireReceivingPairPermission } from "./receivingAccess";
import { readLinkedPartialReturn } from "./linkedReceiptPartialReturnEvidence";
import { planPartialReturnReplay } from "./partialReturnReplayPlan";
import { readPartialReturnStockEvidence } from "./partialReturnReplayStockEvidence";
import { readPartialReturnFinancialEvidence } from "./partialReturnReplayFinancialEvidence";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { auditDigest } from "./cutoverAuditJson";
import { receiptAmendmentTargetMatches } from "./receiptAmendmentFeatureGate";
import { checkPartialReturnAmendmentReadinessTx } from "./partialReturnAmendmentPreflight";

export type PreviewInput = { tradeId: number; expectedVersion: number; receiptId: number };
async function confirmPairOwnerMembership(tx: DbTransaction, actor: EditIdentity, trade: Trade) {
  if (hasRolePermission(actor.actorRole, "system.developer")) return;
  const companies = [trade.sourceCompanyId, trade.destinationCompanyId];
  const memberships = await tx
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, actor.actorUserId), inArray(userCompanyRoles.companyId, companies)));
  if (
    !companies.every((id) =>
      memberships.some((row) => row.companyId === id && hasRolePermission(row.role, "company.owner"))
    )
  )
    rejectEdit("Owner membership in both companies is required", "IC_EDIT_SCOPE", 403);
}
async function loadPreviewTrade(
  tx: DbTransaction,
  input: PreviewInput,
  actor: EditIdentity,
  trade: Trade,
  lock: boolean
) {
  await confirmPairOwnerMembership(tx, actor, trade);
  const data = await loadTradeTx(tx, input.tradeId, lock);
  if (data.trade.version !== input.expectedVersion || data.received?.id !== input.receiptId)
    rejectEdit("The requested linked receipt is stale");
  if (data.originKind !== "excel" || data.source.length !== 1) rejectEdit("Unsupported receipt origin");
  if (data.physical.deletedAt || !data.policy.tradeEnabled || !(await isNettedIntercompanyTradeTx(tx, trade.id)))
    rejectEdit("Unsupported trade");
  return data;
}
export async function collectPartialReturnReplayEvidence(
  tx: DbTransaction,
  input: PreviewInput,
  actor: EditIdentity,
  trade: Trade,
  lock = false
) {
  const data = await loadPreviewTrade(tx, input, actor, trade, lock);
  const partial = await readLinkedPartialReturn(tx, trade.id);
  if (!partial || partial.receiptId !== input.receiptId)
    rejectEdit("No exact posted partial return matches the selected receipt");
  const plan = planPartialReturnReplay(data, partial);
  const stock = await readPartialReturnStockEvidence(tx, data);
  const financial = await readPartialReturnFinancialEvidence(tx, data, stock);
  const accountingMode = (await isPerpetualInventoryActive(
    tx,
    trade.destinationCompanyId,
    defined(data.received, "active receipt").postingDate
  ))
    ? ("perpetual" as const)
    : ("periodic" as const);
  return {
    tradeId: trade.id,
    receiptId: input.receiptId,
    tradeVersion: data.trade.version,
    companyIds: [trade.sourceCompanyId, trade.destinationCompanyId],
    originalSourcePoIds: data.source.map((row) => row.po.id),
    originalDestinationPoId: data.destination.po.id,
    originalPostingDate: defined(data.received, "active receipt").postingDate,
    partial,
    plan,
    stock,
    financial,
    accountingMode,
  };
}
/** Private exact evidence inspection only. Even a successful read does not permit apply. */
export async function authorizePartialReturnReplay(input: PreviewInput, actor: EditIdentity) {
  if (!hasRolePermission(actor.actorRole, "company.owner") && !hasRolePermission(actor.actorRole, "system.developer"))
    rejectEdit("Owner or Developer permission is required", "IC_EDIT_SCOPE", 403);
  const trade = await assertTradeAccess(input.tradeId, actor);
  if (actor.initiatingCompanyId !== trade.destinationCompanyId)
    rejectEdit("Preview requires the receiving company", "IC_EDIT_SCOPE", 403);
  await requireReceivingPairPermission(trade, actor);
  return trade;
}
export async function previewPartialReturnReceiptAmendment(input: PreviewInput, actor: EditIdentity) {
  const trade = await authorizePartialReturnReplay(input, actor);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(
      async (tx) => {
        const result = await collectPartialReturnReplayEvidence(tx, input, actor, trade);
        const diagnostic = {
          ...result,
          status: "evidence-only" as const,
          applyAvailable: false,
          reviewFingerprint: auditDigest(result),
        };
        if (!receiptAmendmentTargetMatches(input.tradeId, input.receiptId)) return diagnostic;
        const amendmentPreflight = await checkPartialReturnAmendmentReadinessTx(tx, diagnostic, actor.actorUserId);
        return { ...diagnostic, amendmentPreflight };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" }
    )
  );
}
