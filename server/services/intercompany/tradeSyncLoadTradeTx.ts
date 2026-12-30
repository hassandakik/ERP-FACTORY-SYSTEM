import { omitReturnedPairs } from "./activePurchaseLines";
import { validateReturnedImportCost } from "./linkedReceiptPartialReturnEvidence";
import { COMPANY_LOCKS } from "../../lib/companyLocks";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { activeLinkedReceipt } from "./activeLinkedReceipt";
// Extracted from ./tradeSync.ts to keep that module under the source-size cap.
import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import {
  containers,
  intercompanyAuditEvents,
  intercompanyDestinationReceipts,
  intercompanyImportBatchContainers,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  intercompanyTradeLineLinks,
  intercompanyTrades,
  intercompanyTradeSourcePos,
  poLineItems,
  purchaseOrders,
  userCompanyRoles,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { sumMoney } from "../../lib/money";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../security/databaseScopeRuntimeContext";
import {
  getCompanyRequestRuntimeContext,
  runWithCompanyRequestRuntimeContext,
} from "../security/companyRequestRuntimeContext";
import { cents, fullPoCost, requireCostEqual } from "./payment-core/tradeRevisionMath";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { isHistoricalOtwTradeTx, verifyHistoricalOtwManifestTx } from "./payment-core/historicalOtwProvenance";
import {
  excelLineProvenanceInconsistent,
  historicalLifecycleHeld,
  historicalLineProvenanceInconsistent,
  historicalManifestInput,
  lineMappingCrossesTrade,
  lineMappingIncomplete,
  sourcePosInconsistent,
  tradeOwnershipMismatch,
} from "./tradeSyncTradeConsistency";

export class IntercompanyEditError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 409
  ) {
    super(message);
    this.name = "IntercompanyEditError";
  }
}

export function rejectEdit(message: string, code = "IC_EDIT_UNSAFE", status = 409): never {
  throw new IntercompanyEditError(code, message, status);
}

export const IMPORT_LOCK = COMPANY_LOCKS.linkedTrade;

const REQUEST_KEY = /^[A-Za-z0-9._:-]{8,128}$/;

export type EditIdentity = { initiatingCompanyId: number; actorUserId: string; actorRole: string };

export type LinkedLineEdit = {
  lineLinkId: number;
  quantity: string;
  rate: string;
  itemName: string;
  replacementStockItemId?: number;
};

export type LinkedTradeEditInput = {
  tradeId: number;
  expectedVersion: number;
  requestKey: string;
  postingDate: string;
  reason: string;
  supplierCharges?: import("./trade-sync/supplierCharges").SupplierCharges;
  lines: LinkedLineEdit[];
};

export type Trade = typeof intercompanyTrades.$inferSelect;

type Po = typeof purchaseOrders.$inferSelect;

type SourcePo = { po: Po; lines: (typeof poLineItems.$inferSelect)[] };

export type TradeData = {
  trade: Trade;
  physical: typeof containers.$inferSelect & { deletedAt?: string | null };
  policy: typeof intercompanyRelationshipPolicies.$inferSelect;
  source: SourcePo[];
  destination: SourcePo;
  links: (typeof intercompanyTradeLineLinks.$inferSelect)[];
  imported: typeof intercompanyImportBatchContainers.$inferSelect;
  received: typeof intercompanyDestinationReceipts.$inferSelect | null;
  originKind: "excel" | "historical-po";
  historicalReceiptBasis?: { mode: "git" | "historical-periodic"; accountId: number | null };
};

export const postingDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value + "T12:00:00Z"))) {
    rejectEdit("Enter a valid accounting adjustment posting date", "IC_EDIT_DATE", 422);
  }
  return value;
};

export function validateRequestKey(value: string) {
  if (!REQUEST_KEY.test(value)) rejectEdit("Edit request key is invalid", "IC_EDIT_KEY", 422);
  return value;
}

export async function requireMembership(identity: EditIdentity) {
  const { initiatingCompanyId, actorUserId, actorRole } = identity;
  if (
    !Number.isSafeInteger(initiatingCompanyId) ||
    initiatingCompanyId < 1 ||
    !actorUserId ||
    !isPrivilegedRole(actorRole)
  ) {
    rejectEdit("Owner, Admin or Developer permission is required", "IC_EDIT_FORBIDDEN", 403);
  }
  if (!hasRolePermission(actorRole, "system.developer")) {
    const [membership] = await db
      .select()
      .from(userCompanyRoles)
      .where(and(eq(userCompanyRoles.userId, actorUserId), eq(userCompanyRoles.companyId, initiatingCompanyId)));
    if (!membership || !isPrivilegedRole(membership.role)) {
      rejectEdit("Company edit permission was revoked", "IC_EDIT_FORBIDDEN", 403);
    }
  }
}

/** Both companies may edit the same financial transaction, but only with a verified session company. */
export async function withTradeScope<T>(identity: EditIdentity, affected: readonly number[], work: () => Promise<T>) {
  await requireMembership(identity);
  const scope = getDatabaseScopeRuntimeContext();
  if (scope?.kind === "tenant" && scope.companyId !== identity.initiatingCompanyId) {
    rejectEdit("Database scope disagrees with session", "IC_EDIT_SCOPE", 403);
  }
  const ctx = getCompanyRequestRuntimeContext();
  if (ctx && ctx.companyId !== identity.initiatingCompanyId) {
    rejectEdit("Company changed during request", "IC_EDIT_SCOPE", 403);
  }
  const authorizedCompanyIds = [...new Set([identity.initiatingCompanyId, ...affected])];
  const run = () =>
    runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(identity.initiatingCompanyId, authorizedCompanyIds, "authorized-companies"),
      work
    );
  return ctx
    ? runWithCompanyRequestRuntimeContext(
        { ...ctx, authorizedCompanyIds: [...new Set([...(ctx.authorizedCompanyIds ?? []), ...authorizedCompanyIds])] },
        run
      )
    : run();
}

export async function loadTradeTx(
  tx: DbTransaction,
  tradeId: number,
  lock = true,
  historicalReceiptRehearsal = false
): Promise<TradeData> {
  const query = tx.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, tradeId));
  const [trade] = lock ? await query.for("update") : await query;
  if (!trade || trade.state !== "active" || !trade.destinationPoId) rejectEdit("Trade is not active");
  const [[physical], [policy], sourceLinks, [dest], links, [imported], [received]] = await Promise.all([
    tx
      .select({ ...getTableColumns(containers), deletedAt: sql<string | null>`to_jsonb(${containers})->>'deleted_at'` })
      .from(containers)
      .where(eq(containers.id, trade.physicalContainerId)),
    tx
      .select()
      .from(intercompanyRelationshipPolicies)
      .where(eq(intercompanyRelationshipPolicies.id, trade.relationshipId)),
    tx.select().from(intercompanyTradeSourcePos).where(eq(intercompanyTradeSourcePos.tradeId, trade.id)),
    tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, trade.destinationPoId)),
    tx.select().from(intercompanyTradeLineLinks).where(eq(intercompanyTradeLineLinks.tradeId, trade.id)),
    tx.select().from(intercompanyImportBatchContainers).where(eq(intercompanyImportBatchContainers.tradeId, trade.id)),
    tx
      .select()
      .from(intercompanyDestinationReceipts)
      .where(and(eq(intercompanyDestinationReceipts.tradeId, trade.id), activeLinkedReceipt())),
  ]);
  if (!physical || !policy || !dest || !imported || !sourceLinks.length) rejectEdit("Trade documents are incomplete");
  const [batch] = await tx
    .select()
    .from(intercompanyImportBatches)
    .where(eq(intercompanyImportBatches.id, imported.batchId));
  if (!batch) rejectEdit("Trade provenance is missing");
  let historicalReceiptBasis: TradeData["historicalReceiptBasis"];
  const applyOrigin = async () => {
    if (batch.originKind === "historical-po") {
      if (historicalLineProvenanceInconsistent(links)) rejectEdit("Historical PO line provenance is inconsistent");
      guardHistoricalConversion(tx, trade, lock, historicalReceiptRehearsal);
      historicalReceiptBasis = await verifyHistoricalOtwManifestTx(
        tx,
        historicalManifestInput({ trade, physical, dest, batch, imported, links, policy })
      );
    } else if (excelLineProvenanceInconsistent(batch, links)) {
      rejectEdit("Trade line provenance is inconsistent");
    }
    if (tradeOwnershipMismatch({ trade, physical, dest, policy })) {
      rejectEdit("Trade ownership and financial mapping do not match");
    }
  };
  await applyOrigin();
  const poIds = sourceLinks.map((link) => link.sourcePoId);
  const sourcePos = await tx.select().from(purchaseOrders).where(inArray(purchaseOrders.id, poIds));
  if (sourcePosInconsistent(sourcePos, poIds, { trade, physical })) {
    rejectEdit("Original supplier POs are no longer consistent");
  }
  const [srcLines, dstLines] = await Promise.all([
    tx.select().from(poLineItems).where(inArray(poLineItems.poId, poIds)),
    tx.select().from(poLineItems).where(eq(poLineItems.poId, dest.id)),
  ]);
  if (lineMappingIncomplete(links, srcLines, dstLines)) {
    rejectEdit("Full source-to-destination line mapping is missing");
  }
  if (lineMappingCrossesTrade(links, srcLines, dstLines)) {
    rejectEdit("A mapped purchase line belongs to the wrong trade");
  }
  const { sourceLines, destinationLines, activeLinks } = await omitReturnedPairs(tx, tradeId, srcLines, dstLines, links);
  const source = sourcePos.map((po) => ({ po, lines: sourceLines.filter((l) => l.poId === po.id) }));
  const total = sumMoney(source.map((g) => fullPoCost(g.po)));
  requireCostEqual("Source/destination POs", total, fullPoCost(dest));
  await validatePhysicalCost(tx, tradeId, total, physical, imported);
  return {
    trade,
    physical,
    policy,
    source,
    destination: { po: dest, lines: destinationLines },
    links: activeLinks, imported,
    received: received ?? null,
    originKind: resolveOriginKind(batch),
    ...(historicalReceiptBasis ? { historicalReceiptBasis } : {}),
  };
}
/**
 * The import audit locks the accounting treatment per trade. Older imports
 * retain their historical accounting until an explicit reviewed restatement.
 */
export async function isNettedIntercompanyTradeTx(tx: DbTransaction, tradeId: number): Promise<boolean> {
  if (await isHistoricalOtwTradeTx(tx, tradeId)) return true;
  const [event] = await tx
    .select({ payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventType, "container-import-confirmed"),
        sql`${intercompanyAuditEvents.eventKey} LIKE ${"ic-container-import:%:" + tradeId}`
      )
    )
    .limit(1);
  if ((event?.payload as { technicalProfitNetting?: unknown } | null)?.technicalProfitNetting === true) {
    return true;
  }
  const [normalized] = await tx
    .select({ id: intercompanyAuditEvents.id })
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, "ic-technical-profit-normalized:" + tradeId))
    .limit(1);
  return Boolean(normalized);
}

function guardHistoricalConversion(
  tx: DbTransaction,
  trade: { id: number },
  lock: boolean,
  historicalReceiptRehearsal: boolean
) {
  if (historicalLifecycleHeld(tx, trade.id, { lock, historicalReceiptRehearsal }))
    rejectEdit(
      "Historical PO conversion requires its dedicated lifecycle reconciliation",
      "IC_HISTORICAL_LIFECYCLE_HELD"
    );
}

function resolveOriginKind(batch: { originKind: string }) {
  return batch.originKind === "historical-po" ? "historical-po" : "excel";
}

async function validatePhysicalCost(
  tx: DbTransaction,
  tradeId: number,
  total: import("decimal.js").default,
  physical: { grandTotal: string | null },
  imported: { confirmedLandedCost: string | null }
) {
  requireCostEqual("Physical container", total, cents(physical.grandTotal ?? "0"));
  await validateReturnedImportCost(tx, tradeId, total, imported.confirmedLandedCost);
}
