import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { intercompanyAuditEvents } from "@shared/schema";
import type { db, DbTransaction } from "../../db";
import type { IncomingStockLine, StockAliasIdentity, StockIdentity } from "./destinationStockMapping";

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
export type KinshasaHistoricalStockProof = z.infer<typeof schema>;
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
      .filter((row) => row.destinationCompanyId === 8 && /^eg\d+$/i.test(row.barcode.trim()))
      .map((row) => normalize(row.barcode))
  );
  const aliasIds = new Set(
    input.aliases.filter((x) => x.companyId === 8 && codes.has(normalize(x.aliasCode))).map((x) => x.stockItemId)
  );
  const ids = input.items
    .filter(
      (item) =>
        item.companyId === 8 &&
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
  return proofs;
}
