import { and, eq } from "drizzle-orm";
import { stockGroups } from "@shared/schema";
import type { DbTransaction } from "../../../db";

/** Preserve the name lookup and recover the winner of a concurrent category-code insert. */
export async function resolveFactoryStockGroup(
  tx: DbTransaction,
  companyId: number,
  name: string,
  makeCode: () => string,
) {
  const [existing] = await tx
    .select({ id: stockGroups.id })
    .from(stockGroups)
    .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.name, name)));
  if (existing) return existing.id;

  const code = makeCode();
  const [created] = await tx
    .insert(stockGroups)
    .values({ companyId, name, code })
    .onConflictDoNothing()
    .returning({ id: stockGroups.id });
  if (created) return created.id;

  const [winner] = await tx
    .select({ id: stockGroups.id })
    .from(stockGroups)
    .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.code, code)));
  return winner?.id;
}
