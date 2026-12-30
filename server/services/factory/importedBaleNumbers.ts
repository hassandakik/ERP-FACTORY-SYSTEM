/** The numbers of bales imported from a file: after the company's largest, or from a PC's own range offline. */
import { eq, sql } from "drizzle-orm";
import { factoryBales, factoryBaleSequences } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { notPrintedOffline } from "../../lib/factoryBaleReferenceMax";
import { offlineBaleNumbers } from "./baleNumbers";

const FIRST_IMPORTED = 300000;

export interface ImportedBaleNumbers {
  first: number;
  offline: boolean;
}

export async function reserveImportedBaleNumbersTx(
  tx: DbTransaction,
  companyId: number,
  count: number
): Promise<ImportedBaleNumbers> {
  const own = await offlineBaleNumbers(count);
  if (own !== null) return { first: own, offline: true };
  const [largest] = await tx
    .select({
      n: sql<
        number | null
      >`MAX(CAST(SUBSTRING(reference_number FROM 4) AS INTEGER)) FILTER (WHERE ${notPrintedOffline})`,
    })
    .from(factoryBales)
    .where(eq(factoryBales.companyId, companyId));
  return { first: Math.max(Number(largest?.n ?? 0) + 1, FIRST_IMPORTED), offline: false };
}

/** Keeps the company's counter past the imported references. A PC's own range has no counter to move. */
export async function advanceBaleCounterTx(
  tx: DbTransaction,
  companyId: number,
  numbers: ImportedBaleNumbers,
  next: number
): Promise<void> {
  if (numbers.offline) return;
  const [counter] = await tx.select().from(factoryBaleSequences).where(eq(factoryBaleSequences.companyId, companyId));
  if (!counter) {
    await tx.insert(factoryBaleSequences).values({ companyId, nextNumber: next });
  } else if (next > counter.nextNumber) {
    await tx.update(factoryBaleSequences).set({ nextNumber: next }).where(eq(factoryBaleSequences.id, counter.id));
  }
}
