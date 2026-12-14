/** Global Ledger selections are shared display settings, not journal data.
 * One uniquely keyed row per account makes add/remove idempotent and prevents
 * concurrent users from overwriting each other's entire selection list.
 * No account names or financial amounts are stored in these settings.
 * Callers MUST authorize the source company and account before writing, and
 * independently authorize each source company before exposing read results.
 */
import { and, eq, like } from "drizzle-orm";
import { systemSettings } from "@shared/schema";
import { parseGlobalLedgerAccountKey } from "@shared/globalLedgerPolicy";
import { db } from "../db";

const PREFIX = "global-ledger-pin-v1:";

export async function readSharedGlobalLedgerPins() {
  const rows = await db.select({ key: systemSettings.key }).from(systemSettings)
    .where(and(like(systemSettings.key, PREFIX + "%"), eq(systemSettings.value, "1")));
  return rows.flatMap(row => {
    const pin = parseGlobalLedgerAccountKey(row.key.slice(PREFIX.length));
    return pin && row.key === PREFIX + pin.key ? [pin] : [];
  });
}

export async function setSharedGlobalLedgerPin(accountKey: string, pinned: boolean) {
  const pin = parseGlobalLedgerAccountKey(accountKey);
  if (!pin || pin.key !== accountKey) throw new Error("Invalid Global Ledger account key");
  const key = PREFIX + pin.key;
  if (pinned) {
    await db.insert(systemSettings).values({ key, value: "1" })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value: "1", updatedAt: new Date() } });
  } else {
    await db.delete(systemSettings).where(eq(systemSettings.key, key));
  }
}
