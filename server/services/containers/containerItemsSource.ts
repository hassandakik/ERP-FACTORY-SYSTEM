/**
 * Where Container Verification reads a container's loaded items from.
 *
 * The container page shows the items of the current company's own purchase
 * orders on the container. Verification must compare against exactly those
 * lines: a destination company's resale PO of an intercompany trade carries
 * the same container id and must not be counted a second time, and a line's
 * name comes from its stock item (following a merge) like the container page.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { poLineItems, purchaseOrders, stockItems, supplierContainerLoadedItems } from "@shared/schema";
import { toMoney } from "../../lib/money";

export interface ContainerItemRow {
  containerId: number;
  barcode: string;
  itemName: string | null;
  qty: number;
  weightPerBale: string | null;
  pricePerBale: string | null;
}

export interface ContainerPoItems {
  rows: ContainerItemRow[];
  /** PO lines left out because their stock item has no code. */
  skipped: number;
  totalLines: number;
}

/** The container's own PO lines for this company, as the container page lists them. */
export async function readContainerPoItems(containerId: number, companyId: number): Promise<ContainerPoItems> {
  const lines = await db
    .select({
      code: sql<string | null>`COALESCE(
        CASE WHEN ${stockItems.deletedAt} IS NULL THEN ${stockItems.code} ELSE NULL END,
        (SELECT si2.code FROM stock_items si2
           JOIN stock_item_merge_logs sml ON sml.kept_item_id = si2.id
           WHERE sml.merged_item_id = ${poLineItems.stockItemId}
           AND si2.deleted_at IS NULL
           LIMIT 1),
        ${stockItems.code}
      )`,
      itemName: sql<string | null>`COALESCE(
        NULLIF(CASE WHEN ${stockItems.deletedAt} IS NULL THEN ${stockItems.name} ELSE NULL END, ''),
        (SELECT NULLIF(si2.name, '') FROM stock_items si2
           JOIN stock_item_merge_logs sml ON sml.kept_item_id = si2.id
           WHERE sml.merged_item_id = ${poLineItems.stockItemId}
           AND si2.deleted_at IS NULL
           LIMIT 1),
        NULLIF(${poLineItems.itemName}, '')
      )`,
      quantity: poLineItems.quantity,
      rate: poLineItems.rate,
    })
    .from(poLineItems)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLineItems.poId))
    .leftJoin(stockItems, eq(stockItems.id, poLineItems.stockItemId))
    .where(and(eq(purchaseOrders.containerId, containerId), eq(purchaseOrders.companyId, companyId)))
    .orderBy(asc(poLineItems.id));

  const rows: ContainerItemRow[] = [];
  let skipped = 0;
  for (const line of lines) {
    const barcode = (line.code || "").trim();
    if (!barcode) {
      skipped++;
      continue;
    }
    rows.push({
      containerId,
      barcode,
      itemName: line.itemName || null,
      qty: Math.round(toMoney(line.quantity).toNumber()),
      weightPerBale: null,
      pricePerBale: line.rate || null,
    });
  }
  return { rows, skipped, totalLines: lines.length };
}

/** Saves an item typed in on the verification page; it is marked so that a refresh keeps it. */
export async function addItemByHand(item: ContainerItemRow) {
  const [saved] = await db
    .insert(supplierContainerLoadedItems)
    .values({ ...item, addedByHand: true })
    .returning();
  return saved;
}

/** Renews the saved copy of the container's lines. Items added by hand stay. */
export function replaceSavedPoItems(containerId: number, rows: ContainerItemRow[]) {
  const ofContainer = eq(supplierContainerLoadedItems.containerId, containerId);
  return db.transaction(async (tx) => {
    const replaced = await tx
      .delete(supplierContainerLoadedItems)
      .where(and(ofContainer, eq(supplierContainerLoadedItems.addedByHand, false)))
      .returning({ id: supplierContainerLoadedItems.id });
    await tx.insert(supplierContainerLoadedItems).values(rows);
    return {
      replaced: replaced.length,
      items: await tx.select().from(supplierContainerLoadedItems).where(ofContainer),
    };
  });
}

/**
 * Items the comparison uses: the container's live PO lines whenever it has
 * any, so a comparison never depends on a stale saved copy, together with the
 * items added by hand. A container with no PO lines (items only typed in or
 * imported here) keeps using the saved list.
 */
export async function readVerificationLoadedItems(containerId: number, companyId: number) {
  const { rows } = await readContainerPoItems(containerId, companyId);
  const saved = await db
    .select()
    .from(supplierContainerLoadedItems)
    .where(eq(supplierContainerLoadedItems.containerId, containerId));
  if (rows.length === 0) return saved;
  return [...rows.map((row, index) => ({ id: -(index + 1), ...row })), ...saved.filter((item) => item.addedByHand)];
}
