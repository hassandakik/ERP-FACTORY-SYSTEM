import { and, eq, isNull } from "drizzle-orm";
import { systemSettings } from "@shared/schema";
import { db } from "../../db";
import { compareVersions, isVerifiedSnapshot, type VerifiedReleaseSnapshot } from "../../../scripts/lib/releaseLedgerSync.mjs";

const KEY = "dakzo_verified_release_snapshot_v1";

function parse(value: string | null | undefined): VerifiedReleaseSnapshot | null {
  if (!value) return null;
  try {
    const candidate: unknown = JSON.parse(value);
    return isVerifiedSnapshot(candidate) ? candidate : null;
  } catch { return null; }
}

async function readRow() {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings)
    .where(eq(systemSettings.key, KEY)).limit(1);
  return row;
}

export async function loadReleaseSnapshot(): Promise<VerifiedReleaseSnapshot | null> {
  return parse((await readRow())?.value);
}

/** Bounded, monotone compare-and-swap on the one existing global setting.
 * A draining previous build must not overwrite a newer verified release. */
export async function saveReleaseSnapshot(snapshot: VerifiedReleaseSnapshot): Promise<void> {
  const value = JSON.stringify(snapshot);
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await readRow();
    if (!row) {
      const created = await db.insert(systemSettings).values({ key: KEY, value })
        .onConflictDoNothing({ target: systemSettings.key }).returning({ key: systemSettings.key });
      if (created.length) return;
      continue;
    }
    const previous = parse(row.value);
    if (previous && compareVersions(previous.history[0].version, snapshot.history[0].version) >= 0) return;
    const changed = await db.update(systemSettings).set({ value, updatedAt: new Date() })
      .where(and(eq(systemSettings.key, KEY), row.value === null ? isNull(systemSettings.value) : eq(systemSettings.value, row.value)))
      .returning({ key: systemSettings.key });
    if (changed.length) return;
  }
  throw new Error("Release snapshot changed while saving; retry on the next tick.");
}
