// Pure consistency checks for a loaded linked trade. The loader rejects the edit when one fails.
import { hasCommittedHistoricalLifecycleAuthority } from "./historical-receipt/committedHistoricalLifecycleAuthority";
import type {
  intercompanyImportBatchContainers,
  intercompanyImportBatches,
  intercompanyRelationshipPolicies,
  intercompanyTradeLineLinks,
  intercompanyTrades,
  poLineItems,
  purchaseOrders,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { defined } from "@shared/defined";

type Trade = typeof intercompanyTrades.$inferSelect;
type Policy = typeof intercompanyRelationshipPolicies.$inferSelect;
type Po = typeof purchaseOrders.$inferSelect;
type LineLink = typeof intercompanyTradeLineLinks.$inferSelect;
type Batch = typeof intercompanyImportBatches.$inferSelect;
type Imported = typeof intercompanyImportBatchContainers.$inferSelect;
type PoLine = typeof poLineItems.$inferSelect;
type Physical = { id: number; companyId: number; supplierId: number | null };

export function historicalLineProvenanceInconsistent(links: LineLink[]) {
  return links.some(
    (l) => l.addedRevisionId !== null || l.originalExcelRow !== null || l.originalPoLineId !== l.destinationLineId
  );
}

export function excelLineProvenanceInconsistent(batch: Batch, links: LineLink[]) {
  return (
    batch.originKind !== "excel" ||
    links.some((l) => (l.originalExcelRow === null && l.addedRevisionId === null) || l.originalPoLineId !== null)
  );
}

/** The original supplier liability was transferred through a migration
 * clearing pair, not a fresh external invoice. Ordinary mutation/reversal
 * paths must not assume a pristine workbook import. */
export function historicalLifecycleHeld(
  tx: DbTransaction,
  tradeId: number,
  mode: { lock: boolean; historicalReceiptRehearsal: boolean }
) {
  return (
    mode.lock &&
    (!mode.historicalReceiptRehearsal ||
      (process.env.NODE_ENV !== "test" && !hasCommittedHistoricalLifecycleAuthority(tx, tradeId)))
  );
}

export function historicalManifestInput(documents: {
  trade: Trade;
  physical: Physical;
  dest: Po;
  batch: Batch;
  imported: Imported;
  links: LineLink[];
  policy: Policy;
}) {
  const { trade, physical, dest, batch, imported, links, policy } = documents;
  return {
    tradeId: trade.id,
    containerId: physical.id,
    sourceCompanyId: trade.sourceCompanyId,
    sourcePoId: defined(trade.originalSupplierPoId, "original supplier PO"),
    destinationPoId: dest.id,
    manifestDigest: batch.fileSha256,
    landedCost: imported.confirmedLandedCost,
    lineIds: links.map((l) => l.destinationLineId),
    policy,
    destinationPurchaseVoucherId: dest.voucherId,
  };
}

export function tradeOwnershipMismatch(documents: { trade: Trade; physical: Physical; dest: Po; policy: Policy }) {
  const { trade, physical, dest, policy } = documents;
  return (
    physical.companyId !== trade.sourceCompanyId ||
    dest.companyId !== trade.destinationCompanyId ||
    dest.containerId !== physical.id ||
    dest.supplierId !== policy.destinationSupplierId ||
    policy.sourceCompanyId !== trade.sourceCompanyId ||
    policy.destinationCompanyId !== trade.destinationCompanyId ||
    policy.relationshipType !== "container_trade" ||
    policy.baseCurrency !== "USD"
  );
}

export function sourcePosInconsistent(sourcePos: Po[], poIds: number[], owner: { trade: Trade; physical: Physical }) {
  const { trade, physical } = owner;
  return (
    sourcePos.length !== poIds.length ||
    sourcePos.some(
      (po) =>
        po.companyId !== trade.sourceCompanyId ||
        po.containerId !== physical.id ||
        po.supplierId !== physical.supplierId ||
        po.currency !== "USD"
    )
  );
}

export function lineMappingIncomplete(links: LineLink[], srcLines: PoLine[], dstLines: PoLine[]) {
  return !links.length || links.length !== srcLines.length || links.length !== dstLines.length;
}

export function lineMappingCrossesTrade(links: LineLink[], srcLines: PoLine[], dstLines: PoLine[]) {
  const sourceIds = new Set(srcLines.map((l) => l.id)),
    destinationIds = new Set(dstLines.map((l) => l.id));
  return links.some((l) => !sourceIds.has(l.sourceLineId) || !destinationIds.has(l.destinationLineId));
}
