import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { hasCommittedHistoricalLifecycleAuthority } from "../historical-receipt/committedHistoricalLifecycleAuthority";
import type { intercompanyTradeRevisions } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { auditDigest, validCutoverDate } from "../payment-core/cutoverAuditCore";
import { type EditIdentity, type LinkedTradeEditInput, type TradeData, rejectEdit } from "../tradeSync";
import { normalizeHistoricalCharges, type HistoricalChargeAmounts } from "./historicalPoCostAdjustment";
import type { HistoricalFreightPayerChange } from "../historicalFreightReallocation";
import { normalizeFreightCreditor } from "@shared/historicalFreightReallocation";

export type HistoricalLineAdjustmentInput = Omit<LinkedTradeEditInput, "lines"> & {
  lines: (LinkedTradeEditInput["lines"][number] & { replacementStockItemId?: number })[];
  supplierAdjustmentReference: string;
  documentEvidence: string;
  confirmedNewSupplierAdjustment: true;
  charges?: HistoricalChargeAmounts;
  freightPayerChange?: HistoricalFreightPayerChange;
  additionalCarrierFreight?: true;
};

type Trade = TradeData["trade"];
type LineEdit = HistoricalLineAdjustmentInput["lines"][number];
type LineLink = TradeData["links"][number];
type Revision = typeof intercompanyTradeRevisions.$inferSelect;

export function assertHistoricalEditAuthority(tx: DbTransaction, identity: EditIdentity, trade: Trade) {
  if (!(
    (process.env.NODE_ENV === "test" && hasRolePermission(identity.actorRole, "system.developer")) ||
    hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "goods-adjustment") ||
    hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "locked-freight") ||
    hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "initial-freight") ||
    hasCommittedHistoricalLifecycleAuthority(tx, trade.id, "additional-carrier-freight")
  ))
    throw new Error("Historical PO edit requires an authorized trade operation");
}

function invalidTradeIdentity(input: HistoricalLineAdjustmentInput, identity: EditIdentity, trade: Trade) {
  return (
    input.tradeId !== trade.id ||
    ![trade.sourceCompanyId, trade.destinationCompanyId].includes(identity.initiatingCompanyId) ||
    !validCutoverDate(input.postingDate)
  );
}

function invalidRequestShape(input: HistoricalLineAdjustmentInput) {
  return (
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !input.reason?.trim() ||
    input.reason.length > 1000 ||
    !Array.isArray(input.lines) ||
    !input.lines.length ||
    input.lines.length > 3000
  );
}

function invalidAdjustmentEvidence(input: HistoricalLineAdjustmentInput) {
  return (
    input.confirmedNewSupplierAdjustment !== true ||
    typeof input.supplierAdjustmentReference !== "string" ||
    input.supplierAdjustmentReference.trim().length < 5 ||
    input.supplierAdjustmentReference.length > 180 ||
    typeof input.documentEvidence !== "string" ||
    input.documentEvidence.trim().length < 8 ||
    input.documentEvidence.length > 2000
  );
}

export function assertHistoricalEditRequest(
  input: HistoricalLineAdjustmentInput,
  identity: EditIdentity,
  trade: Trade
) {
  if (invalidTradeIdentity(input, identity, trade) || invalidRequestShape(input) || invalidAdjustmentEvidence(input))
    rejectEdit("Verified company pair and new supplier adjustment evidence required");
}

export function assertFreightPayerChange(change: HistoricalLineAdjustmentInput["freightPayerChange"]) {
  if (change) {
    normalizeFreightCreditor(change.creditor);
    if (change.confirmedUnpaidFreight !== true)
      rejectEdit("Confirm reviewed unpaid freight before changing its creditor");
  }
}

export function historicalEditFingerprint(
  input: HistoricalLineAdjustmentInput,
  reference: string,
  documentEvidence: string
) {
  return auditDigest({
    tradeId: input.tradeId,
    expectedVersion: input.expectedVersion,
    postingDate: input.postingDate,
    reason: input.reason.trim(),
    reference,
    documentEvidence,
    lines: [...input.lines].sort((a, b) => a.lineLinkId - b.lineLinkId),
    ...(input.charges ? { charges: normalizeHistoricalCharges(input.charges) } : {}),
    ...(input.freightPayerChange ? { freightPayerChange: input.freightPayerChange } : {}),
    ...(input.additionalCarrierFreight ? { additionalCarrierFreight: true } : {}),
  });
}

export function replayedHistoricalEdit(duplicate: Revision, input: HistoricalLineAdjustmentInput, fingerprint: string) {
  const e = duplicate.evidence as { historicalAdjustment?: boolean; requestFingerprint?: string };
  if (
    duplicate.tradeId !== input.tradeId ||
    duplicate.kind !== "line_edit" ||
    duplicate.state !== "completed" ||
    e.historicalAdjustment !== true ||
    e.requestFingerprint !== fingerprint
  )
    rejectEdit("Historical adjustment request key was reused with different evidence", "IC_EDIT_REPLAY");
  return {
    tradeId: input.tradeId,
    revisionId: duplicate.id,
    version: duplicate.revisionNumber,
    landedCost: duplicate.amountAfter,
    replayed: true,
  };
}

export function assertUnchangedHistoricalTrade(data: TradeData, expectedVersion: number, trade: Trade) {
  if (
    data.originKind !== "historical-po" ||
    data.source.length !== 1 ||
    data.physical.deletedAt ||
    !data.policy.tradeEnabled ||
    data.trade.version !== expectedVersion ||
    data.trade.sourceCompanyId !== trade.sourceCompanyId ||
    data.trade.destinationCompanyId !== trade.destinationCompanyId
  )
    rejectEdit("Verified unchanged historical single-PO trade required");
}

export function assertEachLinkOnce(lines: LineEdit[], links: LineLink[]) {
  if (lines.length !== links.length || new Set(lines.map((l) => l.lineLinkId)).size !== lines.length)
    rejectEdit("Submit each linked row exactly once");
}
