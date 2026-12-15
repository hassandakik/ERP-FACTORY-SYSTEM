import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { intercompanyAuditEvents, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import type { EditIdentity, TradeData } from "./tradeSyncLoadTradeTx";
import { rejectEdit } from "./tradeSyncLoadTradeTx";
import { defined } from "@shared/defined";

type Item = typeof stockItems.$inferSelect;
export type HistoricalArticleCorrection = {
  lineLinkId: number;
  sourceId: number;
  destId: number;
  sourceBefore: number;
  destinationBefore: number;
  sourceAfter: number;
  destinationAfter: number;
  nameBefore: string;
  nameAfter: string;
};
const norm = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const usable = (item: Item) =>
  item.active && !item.deletedAt && !!norm(item.code) && !!norm(item.name) && !!norm(item.uom);

type ArticleCorrectionInput = {
  lineLinkId: number;
  sourceId: number;
  destId: number;
  sourceBefore: number;
  destinationBefore: number;
  nameBefore: string;
  selectedId: number;
  itemName: string;
};

type ArticlePair = { source: number; destination: number; local: number; other: number };

async function scopedArticleMapping(tx: DbTransaction, pair: ArticlePair, selected: Item) {
  const { source, destination, local } = pair;
  const mapped = await tx
    .select({ payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.sourceCompanyId, source),
        eq(intercompanyAuditEvents.eventType, "properties-historical-stock-source-identity"),
        sql`${intercompanyAuditEvents.payload}->>'erpCompanyId'=${String(destination)}`,
        local === source
          ? sql`${intercompanyAuditEvents.payload}->>'propertiesStockItemId'=${String(selected.id)}`
          : sql`${intercompanyAuditEvents.payload}->>'erpStockItemId'=${String(selected.id)}`
      )
    )
    .limit(2);
  const mappedIds = mapped.map((e) => {
    const p = e.payload as { propertiesStockItemId?: number; erpStockItemId?: number; original?: { uom?: string } };
    if (p.original?.uom === undefined || norm(p.original.uom) !== norm(selected.uom))
      rejectEdit("Scoped article unit evidence changed");
    return local === source ? p.erpStockItemId : p.propertiesStockItemId;
  });
  if (mapped.length > 1 || mappedIds.some((id) => !Number.isSafeInteger(id) || Number(id) < 1))
    rejectEdit("Ambiguous scoped article mapping");
  return mappedIds;
}

async function counterpartCandidatesTx(
  tx: DbTransaction,
  pair: ArticlePair,
  match: { mappedIds: (number | undefined)[]; selected: Item }
) {
  const { other } = pair;
  const { mappedIds, selected } = match;
  const candidates = mappedIds.length
    ? await tx
        .select()
        .from(stockItems)
        .where(
          and(
            eq(stockItems.companyId, other),
            eq(stockItems.id, defined(mappedIds[0], "mapped stock item id")),
            eq(stockItems.active, true),
            isNull(stockItems.deletedAt)
          )
        )
        .for("update")
    : await tx
        .select()
        .from(stockItems)
        .where(
          and(
            eq(stockItems.companyId, other),
            eq(stockItems.active, true),
            isNull(stockItems.deletedAt),
            sql`lower(btrim(${stockItems.code}))=lower(btrim(${selected.code}))`
          )
        )
        .limit(3)
        .for("update");
  if (
    candidates.length !== 1 ||
    !usable(candidates[0]) ||
    norm(candidates[0].uom) !== norm(selected.uom) ||
    (!mappedIds.length &&
      (norm(candidates[0].code) !== norm(selected.code) || norm(candidates[0].name) !== norm(selected.name)))
  )
    rejectEdit(
      "No unique verified counterpart article. Create or review the matching master in the other company first."
    );
  return candidates;
}

/** A selection in either company resolves to exactly one verified pair. Never
 * guess by a similar name, or change an original master record in place. */
export async function resolveHistoricalArticleCorrectionTx(
  tx: DbTransaction,
  data: TradeData,
  actor: EditIdentity,
  input: ArticleCorrectionInput
): Promise<HistoricalArticleCorrection> {
  const source = data.trade.sourceCompanyId,
    destination = data.trade.destinationCompanyId;
  const local = actor.initiatingCompanyId,
    other = local === source ? destination : source;
  if (![source, destination].includes(local)) rejectEdit("Article correction must originate in the linked pair");
  const [selected] = await tx
    .select()
    .from(stockItems)
    .where(
      and(
        eq(stockItems.id, input.selectedId),
        eq(stockItems.companyId, local),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt)
      )
    )
    .for("update");
  if (!selected || !usable(selected) || input.itemName !== selected.name)
    rejectEdit("Select an active article from the initiating company");
  const originals = await tx
    .select()
    .from(stockItems)
    .where(inArray(stockItems.id, [input.sourceBefore, input.destinationBefore]))
    .for("update");
  const a = originals.find((x) => x.id === input.sourceBefore && x.companyId === source);
  const b = originals.find((x) => x.id === input.destinationBefore && x.companyId === destination);
  if (!a || !b || norm(a.uom) !== norm(b.uom) || norm(selected.uom) !== norm(a.uom))
    rejectEdit("Article correction cannot change the booked unit of measure");
  // Distinct scoped historical identities are authoritative when present.
  const pair = { source, destination, local, other };
  const mappedIds = await scopedArticleMapping(tx, pair, selected);
  const candidates = await counterpartCandidatesTx(tx, pair, { mappedIds, selected });
  const counterpart = candidates[0],
    sourceAfter = local === source ? selected : counterpart,
    destAfter = local === destination ? selected : counterpart;
  if (
    sourceAfter.id === input.sourceBefore &&
    destAfter.id === input.destinationBefore &&
    destAfter.name === input.nameBefore
  )
    rejectEdit("Article identity is unchanged");
  return {
    lineLinkId: input.lineLinkId,
    sourceId: input.sourceId,
    destId: input.destId,
    sourceBefore: input.sourceBefore,
    destinationBefore: input.destinationBefore,
    sourceAfter: sourceAfter.id,
    destinationAfter: destAfter.id,
    nameBefore: input.nameBefore,
    nameAfter: destAfter.name,
  };
}
