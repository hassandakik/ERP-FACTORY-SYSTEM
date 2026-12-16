// Extracted from ./browserOutbox.ts
import { db, type BrowserOperationRecord } from "../db";
import { type BrowserActor } from "./browserOutboxHelpers";

export function owned(
  actor: BrowserActor,
  record: BrowserOperationRecord | undefined
): record is BrowserOperationRecord {
  return !!record && record.companyId === actor.companyId && record.userId === actor.userId;
}

/** Change a record's delivery state (only the owner's records). */
export async function updateBrowserOperation(
  actor: BrowserActor,
  id: string,
  patch: Partial<BrowserOperationRecord>
): Promise<BrowserOperationRecord | null> {
  return db.transaction("rw", db.browserOperations, async () => {
    const current = await db.browserOperations.get(id);
    if (!owned(actor, current)) return null;
    const next = {
      ...current,
      ...patch,
      id: current.id,
      companyId: current.companyId,
      userId: current.userId,
      updatedAt: Date.now(),
    };
    await db.browserOperations.put(next);
    return next;
  });
}
