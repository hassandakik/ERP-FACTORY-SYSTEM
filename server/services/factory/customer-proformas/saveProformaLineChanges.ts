/** The changed lines of one proforma save. The caller's transaction applies all of them, or none. */
import { eq, inArray } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpHandlers";
import { MoneyDecimal } from "../../../lib/money";
import { customerProformaLines, type InsertCustomerProformaLine, type customerProformas } from "@shared/schema";
import { defined } from "@shared/defined";
import {
  normalizeFactoryPriceCode,
  resolveFactoryProformaPricing,
  type FactoryPriceDefaults,
} from "@shared/factoryPriceFallback";
import { addLineToOpenLoadingPlans, updateLineInOpenLoadingPlans } from "./openLoadingPlanLines";

type Proforma = typeof customerProformas.$inferSelect;
export type ProformaLine = typeof customerProformaLines.$inferSelect;

export interface ProformaLineChanges {
  create: Omit<InsertCustomerProformaLine, "proformaId">[];
  update: (Pick<ProformaLine, "id" | "quantity" | "pricePerBale" | "pricePerKg"> & { pricingMode: string })[];
  /** Line ids. */
  remove: number[];
}

const articleKey = (code: string) => code.trim().toLowerCase();

/** Refuses the save when a line is not on this proforma or an article would be on it twice. */
function assertChangesFit(changes: ProformaLineChanges, existing: ReadonlyMap<number, ProformaLine>): void {
  const touched = [...changes.update.map((line) => line.id), ...changes.remove];
  if (touched.some((id) => !existing.has(id))) throw new HttpError(404, "Proforma line not found");
  if (new Set(touched).size !== touched.length) throw new HttpError(400, "A proforma line was sent twice");

  const removed = new Set(changes.remove);
  const articles = new Set(
    [...existing.values()].filter((l) => !removed.has(l.id)).map((l) => articleKey(l.articleCode))
  );
  for (const line of changes.create) {
    const key = articleKey(line.articleCode);
    if (articles.has(key)) throw new HttpError(400, "Article code already exists in this proforma");
    articles.add(key);
  }
}

function kgPricingChanged(before: ProformaLine, after: ProformaLine): boolean {
  return (
    before.pricingMode !== after.pricingMode ||
    !new MoneyDecimal(before.pricePerKg ?? 0).equals(new MoneyDecimal(after.pricePerKg ?? 0))
  );
}

/** Saves the changes and returns the lines whose price per kg changed. The proforma row is already locked by `tx`. */
export async function saveProformaLineChanges(
  tx: DatabaseOrTransaction,
  { id: proformaId, companyId }: Pick<Proforma, "id" | "companyId">,
  changes: ProformaLineChanges,
  priceDefaults: ReadonlyMap<string, FactoryPriceDefaults>
): Promise<ProformaLine[]> {
  const lines = await tx.select().from(customerProformaLines).where(eq(customerProformaLines.proformaId, proformaId));
  const existing = new Map(lines.map((line) => [line.id, line]));
  assertChangesFit(changes, existing);

  const priced = <Line extends Parameters<typeof resolveFactoryProformaPricing>[0]>(articleCode: string, line: Line) =>
    resolveFactoryProformaPricing(line, priceDefaults.get(normalizeFactoryPriceCode(articleCode)) ?? {});

  if (changes.remove.length > 0) {
    await tx.delete(customerProformaLines).where(inArray(customerProformaLines.id, changes.remove));
  }
  const repriced: ProformaLine[] = [];
  for (const { id, ...change } of changes.update) {
    const before = defined(existing.get(id), "proforma line");
    const [after] = await tx
      .update(customerProformaLines)
      .set({ ...change, ...priced(before.articleCode, { ...before, ...change }) })
      .where(eq(customerProformaLines.id, id))
      .returning();
    if (after.quantity !== before.quantity) await updateLineInOpenLoadingPlans(tx, companyId, after);
    if (kgPricingChanged(before, after)) repriced.push(after);
  }
  for (const line of changes.create) {
    const [inserted] = await tx
      .insert(customerProformaLines)
      .values({ ...line, ...priced(line.articleCode, line), proformaId })
      .returning();
    await addLineToOpenLoadingPlans(tx, companyId, inserted);
  }
  return repriced;
}
