import type { Request } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { factoryPendingBales } from "@shared/schema";
import { db } from "../../../db";
import { lockCompany } from "../../../lib/companyLocks";
import { savePendingBales } from "./pendingBaleStore";
import { finalizeStockEntryTx } from "./finalizeStockEntryTx";
import type { parseStockEntryRequest } from "./parseStockEntryRequest";

type Entry = Extract<Awaited<ReturnType<typeof parseStockEntryRequest>>, { done: false }>;
type EntryItem = { pending?: boolean };

export function splitPendingEntryItems<T extends EntryItem>(items: T[]) {
  // Older clients send pending: true for the entire cart without line-level flags.
  return {
    pending: items.filter((item) => item.pending !== false),
    regular: items.filter((item) => item.pending === false),
  };
}

export async function savePendingStockEntry(req: Request, entry: Entry, date: string) {
  const requestId: string = req.body.pendingRequestId;
  const { pending, regular } = splitPendingEntryItems(entry.items);
  if (!pending.length) throw new Error("At least one pending bale is required");
  return db.transaction(async (tx) => {
    await lockCompany(tx, "priorityScan", entry.companyId);
    if (regular.length) {
      const [existing] = await tx
        .select({ id: factoryPendingBales.id })
        .from(factoryPendingBales)
        .where(and(eq(factoryPendingBales.companyId, entry.companyId), eq(factoryPendingBales.requestId, requestId)))
        .limit(1);
      if (existing)
        throw new Error("This entry was already saved. Reprint FIN in Pending Bales and REF in stock history.");
    }
    const effectiveDate = entry.entryDate ? z.iso.date().parse(entry.entryDate) : date;
    const bales = await savePendingBales(
      tx,
      { ...entry, items: pending },
      requestId,
      Number(req.body.logoId) || null,
      effectiveDate
    );
    if (!regular.length) return { pending: true, bales };

    const result = await finalizeStockEntryTx(tx, { ...entry, items: regular }, req, effectiveDate);
    return {
      ...result,
      totalWeight: result.totalWeight.toNumber(),
      pendingBales: bales,
      autoPrioritySummary: {
        allocated: result.autoPriorityAllocations.length,
        leftInStock: result.bales.length - result.autoPriorityAllocations.length,
      },
    };
  });
}
