import { COMPANY } from "@shared/knownCompanies";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { intercompanyAuditEvents, stockItemMergeLogs } from "@shared/schema";
import type { db, DbTransaction } from "../../../db";
import type { IncomingStockLine, StockAliasIdentity, StockIdentity } from "../destinationStockMapping";

const positiveId = z.number().int().positive();
const eventType = "properties-historical-stock-source-identity";
const schema = z.object({
  version: z.literal("properties-historical-stock-source-identity-v1"),
  propertiesCompanyId: z.literal(13),
  propertiesStockItemId: positiveId,
  erpCompanyId: z.literal(8),
  erpStockItemId: positiveId,
  storageCode: z.string(),
  original: z.object({
    code: z.string(),
    name: z.string(),
    uom: z.string(),
    aliases: z.array(z.string()),
    groupId: positiveId,
  }),
});
export type KinshasaHistoricalStockProof = z.infer<typeof schema> & {
  /** The Properties item that now holds the proven identity: the proof's own
   * item, or the item it was later merged into (migration 0054 replaced the
   * IC-HIST placeholders with one item under the destination code). */
  resolvedPropertiesStockItemId?: number;
};
const key = (itemId: number) => "properties-historical-stock:v1:13:8:" + itemId;
const normalize = (value: string) => value.trim().toLocaleLowerCase("en");

/** Only load audit records for selected items in the authorized import scope. */
export async function loadKinshasaHistoricalStockProofs(
  reader: typeof db | DbTransaction,
  groupId: number | undefined,
  input: {
    lines: readonly IncomingStockLine[];
    items: readonly StockIdentity[];
    aliases: readonly StockAliasIdentity[];
  }
): Promise<ReadonlyMap<number, KinshasaHistoricalStockProof | null>> {
  const proofs = new Map<number, KinshasaHistoricalStockProof | null>();
  if (!groupId) return proofs;
  const codes = new Set(
    input.lines
      .filter((row) => row.destinationCompanyId === COMPANY.KINSHASA && /^eg\d+$/i.test(row.barcode.trim()))
      .map((row) => normalize(row.barcode))
  );
  const aliasIds = new Set(
    input.aliases
      .filter((x) => x.companyId === COMPANY.KINSHASA && codes.has(normalize(x.aliasCode)))
      .map((x) => x.stockItemId)
  );
  const ids = input.items
    .filter(
      (item) =>
        item.companyId === COMPANY.KINSHASA &&
        item.stockGroupId === groupId &&
        (codes.has(normalize(item.code)) || aliasIds.has(item.id))
    )
    .map((item) => item.id);
  if (!ids.length) return proofs;
  const idsByKey = new Map(ids.map((id) => [key(id), id]));
  const rows = await reader
    .select({
      eventKey: intercompanyAuditEvents.eventKey,
      eventType: intercompanyAuditEvents.eventType,
      sourceReference: intercompanyAuditEvents.sourceReference,
      payload: intercompanyAuditEvents.payload,
    })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.sourceCompanyId, 13),
        inArray(intercompanyAuditEvents.eventKey, [...idsByKey.keys()])
      )
    );
  for (const row of rows) {
    const itemId = idsByKey.get(row.eventKey);
    if (itemId === undefined) continue;
    const parsed = schema.safeParse(row.payload);
    // Corrupt or duplicated proof is not an absent proof and must prevent seeding.
    proofs.set(
      itemId,
      !proofs.has(itemId) &&
        row.eventType === eventType &&
        row.sourceReference === "8:" + itemId &&
        parsed.success &&
        parsed.data.erpStockItemId === itemId
        ? parsed.data
        : null
    );
  }
  await resolveMergedProofItems(reader, proofs);
  return proofs;
}

/** Follow stock merges from the proven Properties item to the live kept item. */
async function resolveMergedProofItems(
  reader: typeof db | DbTransaction,
  proofs: Map<number, KinshasaHistoricalStockProof | null>
) {
  const live = [...proofs.values()].filter((proof): proof is KinshasaHistoricalStockProof => !!proof);
  if (!live.length) return;
  const keptBy = new Map<number, number>();
  let pending = [...new Set(live.map((proof) => proof.propertiesStockItemId))];
  for (let depth = 0; pending.length && depth < 5; depth++) {
    const rows = await reader
      .select({ merged: stockItemMergeLogs.mergedItemId, kept: stockItemMergeLogs.keptItemId })
      .from(stockItemMergeLogs)
      .where(and(eq(stockItemMergeLogs.companyId, 13), inArray(stockItemMergeLogs.mergedItemId, pending)));
    const next: number[] = [];
    for (const row of rows) {
      if (keptBy.has(row.merged)) continue;
      keptBy.set(row.merged, row.kept);
      next.push(row.kept);
    }
    pending = next;
  }
  for (const proof of live) {
    let id = proof.propertiesStockItemId;
    for (let depth = 0; depth < 5; depth++) {
      const kept = keptBy.get(id);
      if (kept === undefined) break;
      id = kept;
    }
    proof.resolvedPropertiesStockItemId = id;
  }
}
