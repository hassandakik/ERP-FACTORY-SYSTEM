/**
 * The numbers on bale labels (`REF…`): one place that hands them out.
 *
 * Online they come from the company's counter (`factory_bale_sequences`). A
 * request made on a PC offline takes them from that PC's own range instead,
 * and its replay in the cloud uses exactly the numbers the PC printed: a label
 * already on a bale keeps its number.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { eq } from "drizzle-orm";
import { factoryBaleSequences } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";

/** A run of consecutive numbers. */
export interface BaleNumberRun {
  first: number;
  count: number;
}
type Source = (count: number) => Promise<number>;

const offlineSource = new AsyncLocalStorage<Source>();
const FIRST_NUMBER = 200000;

/** Runs a PC's request with the numbers it takes coming from `source`. */
export function withBaleNumberSource<T>(source: Source, work: () => T): T {
  return offlineSource.run(source, work);
}

/** The source of a replay: the runs the PC used, in the order it used them. */
export function printedBaleNumbers(runs: readonly BaleNumberRun[]): Source {
  const left = [...runs];
  return async (count) => {
    const run = left.shift();
    if (run?.count !== count) throw new HttpError(409, "PHASE9_BALE_NUMBERS_DIVERGED");
    return run.first;
  };
}

/** The first of `count` numbers when this request brings its own; null for the company's counter. */
export async function offlineBaleNumbers(count: number): Promise<number | null> {
  const source = offlineSource.getStore();
  return source && count > 0 ? source(count) : null;
}

/**
 * Takes `count` consecutive numbers and returns the first. `lowest` keeps the
 * counter above numbers already used, whatever it says itself.
 */
export async function takeBaleNumbers(tx: DbTransaction, companyId: number, count: number, lowest?: number) {
  const offline = await offlineBaleNumbers(count);
  if (offline !== null) return offline;
  const [counter] = await tx
    .select()
    .from(factoryBaleSequences)
    .where(eq(factoryBaleSequences.companyId, companyId))
    .for("update");
  const first = Math.max(counter?.nextNumber ?? (lowest === undefined ? FIRST_NUMBER : 0), lowest ?? 0);
  if (counter) {
    await tx
      .update(factoryBaleSequences)
      .set({ nextNumber: first + count })
      .where(eq(factoryBaleSequences.id, counter.id));
  } else {
    await tx.insert(factoryBaleSequences).values({ companyId, nextNumber: first + count });
  }
  return first;
}
