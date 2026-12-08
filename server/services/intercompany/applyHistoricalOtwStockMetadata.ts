import { and, eq, sql } from "drizzle-orm";
import { stockGroups, stockItemCodeAliases, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import type { HistoricalStockAssignment } from "./historicalOtwStockMapping";
import {
  normalizeStockIdentity,
  type HistoricalStockMetadata,
} from "./historicalOtwStockMetadata";

export async function resolveHistoricalPropertiesGroup(
  tx: DbTransaction,
  companyId: number,
  group: NonNullable<HistoricalStockMetadata["group"]>,
  cache: Map<string, number>,
): Promise<number> {
  const key = normalizeStockIdentity(group.code);
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const rows = await tx
    .select()
    .from(stockGroups)
    .where(
      and(
        eq(stockGroups.companyId, companyId),
        sql`lower(trim(${stockGroups.code}))=lower(trim(${group.code}))`,
      ),
    )
    .for("update");
  if (
    rows.length > 1 ||
    rows.some(
      (row) =>
        !row.active ||
        row.deletedAt ||
        normalizeStockIdentity(row.name) !== normalizeStockIdentity(group.name),
    )
  ) {
    throw new Error("Properties stock group changed: " + group.code);
  }
  let id = rows[0]?.id;
  if (id === undefined) {
    const [created] = await tx
      .insert(stockGroups)
      .values({
        companyId,
        code: group.code,
        name: group.name,
        active: true,
      })
      .returning({ id: stockGroups.id });
    id = created.id;
  }
  cache.set(key, id);
  return id;
}

export async function copyHistoricalPropertiesAlias(
  tx: DbTransaction,
  companyId: number,
  stockItemId: number,
  aliasCode: string,
  applied: Map<string, number>,
) {
  const key = normalizeStockIdentity(aliasCode);
  const appliedTo = applied.get(key);
  if (appliedTo === stockItemId) return;
  if (appliedTo !== undefined)
    throw new Error("Properties stock alias has multiple owners: " + aliasCode);
  const primary = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        sql`lower(trim(${stockItems.code}))=lower(trim(${aliasCode}))`,
      ),
    );
  const aliases = await tx
    .select({ stockItemId: stockItemCodeAliases.stockItemId })
    .from(stockItemCodeAliases)
    .where(
      and(
        eq(stockItemCodeAliases.companyId, companyId),
        sql`lower(trim(${stockItemCodeAliases.aliasCode}))=lower(trim(${aliasCode}))`,
      ),
    )
    .for("update");
  if (
    primary.some((row) => row.id !== stockItemId) ||
    aliases.some((row) => row.stockItemId !== stockItemId)
  ) {
    throw new Error("Properties stock alias changed ownership: " + aliasCode);
  }
  if (primary.length === 0 && aliases.length === 0) {
    await tx
      .insert(stockItemCodeAliases)
      .values({ companyId, stockItemId, aliasCode });
  }
  applied.set(key, stockItemId);
}

export type HistoricalStockWriteCache = {
  created: Map<string, number>;
  groups: Map<string, number>;
  aliases: Map<string, number>;
};
export async function sourceStockIds(
  tx: DbTransaction,
  stock: readonly HistoricalStockAssignment[],
  properties: number,
  cache: HistoricalStockWriteCache,
) {
  const { created, groups, aliases } = cache;
  await assertTransactionCompanyScope(tx, properties);
  const out = new Map<number, number>();
  const norm = normalizeStockIdentity;
  for (const a of stock) {
    const key = JSON.stringify([norm(a.code), norm(a.name), norm(a.uom)]);
    const groupId = a.group
      ? await resolveHistoricalPropertiesGroup(tx, properties, a.group, groups)
      : null;
    let id = a.propertiesStockItemId ?? created.get(key) ?? null;
    if (id === null) {
      const codeClash = await tx
        .select({ id: stockItems.id })
        .from(stockItems)
        .where(
          and(
            eq(stockItems.companyId, properties),
            sql`lower(trim(${stockItems.code}))=lower(trim(${a.code}))`,
          ),
        );
      const aliasClash = await tx
        .select({ id: stockItemCodeAliases.id })
        .from(stockItemCodeAliases)
        .where(
          and(
            eq(stockItemCodeAliases.companyId, properties),
            sql`lower(trim(${stockItemCodeAliases.aliasCode}))=lower(trim(${a.code}))`,
          ),
        );
      if (codeClash.length || aliasClash.length)
        throw new Error("Properties stock identity changed");
      const [newItem] = await tx
        .insert(stockItems)
        .values({
          companyId: properties,
          code: a.code,
          name: a.name,
          uom: a.uom,
          stockGroupId: groupId,
          openingQty: "0",
          openingRate: "0",
          openingValue: "0",
          active: true,
        })
        .returning({ id: stockItems.id });
      id = newItem.id;
      created.set(key, id);
    }
    const [item] = await tx
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.id, id), eq(stockItems.companyId, properties)))
      .for("update");
    if (
      !item ||
      !item.active ||
      item.deletedAt ||
      norm(item.code) !== norm(a.code) ||
      norm(item.name) !== norm(a.name) ||
      norm(item.uom) !== norm(a.uom)
    )
      throw new Error(
        "Properties stock identity changed or requires exact metadata mapping",
      );
    if (groupId !== null && item.stockGroupId !== groupId) {
      if (item.stockGroupId !== null)
        throw new Error("Properties item group changed for " + a.code);
      await tx
        .update(stockItems)
        .set({ stockGroupId: groupId })
        .where(
          and(eq(stockItems.id, id), eq(stockItems.companyId, properties)),
        );
    }
    for (const alias of a.aliases)
      await copyHistoricalPropertiesAlias(tx, properties, id, alias, aliases);
    out.set(a.originalPoLineId, id);
  }
  return out;
}
