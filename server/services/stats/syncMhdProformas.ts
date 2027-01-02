import { createHash } from "node:crypto";
import { eq, like, or, sql } from "drizzle-orm";
import { defined } from "@shared/defined";
import { mergeProformas, savedProforma, type AccountRequest } from "@shared/mhdAccount";
import { systemSettings } from "@shared/schema";
import { db } from "../../db";

/** Merges one person's proforma drafts and panel position with the copy saved for their account. */
export async function syncMhdProformas(userId: string, company: number, data: AccountRequest) {
  const owner = createHash("sha256").update(userId).digest("hex").slice(0, 40);
  const prefix = "mhd:" + owner + ":" + company + ":";
  const positionKey = "mhd:" + owner + ":position";
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${positionKey}))`);
    const rows = await tx
      .select()
      .from(systemSettings)
      .where(or(like(systemSettings.key, prefix + "%"), eq(systemSettings.key, positionKey)));
    const before = rows
      .filter((r) => r.key.startsWith(prefix))
      .map((r) => savedProforma.parse(JSON.parse(defined(r.value, "saved proforma"))));
    const drafts = mergeProformas(before, data);
    const write = async (key: string, payload: unknown) => {
      const value = JSON.stringify(payload);
      await tx
        .insert(systemSettings)
        .values({ key, value })
        .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
    };
    const old = new Map(before.map((d) => [d.id, d.revision]));
    for (const d of before)
      if (!drafts.has(d.id)) await tx.delete(systemSettings).where(eq(systemSettings.key, prefix + d.id));
    for (const d of drafts.values()) if (old.get(d.id) !== d.revision) await write(prefix + d.id, d);
    const saved = rows.find((r) => r.key === positionKey);
    let position = saved ? JSON.parse(defined(saved.value, "saved panel position")) : null;
    if (data.position && (!data.position.initial || !saved)) {
      position = data.position.point;
      await write(positionKey, position);
    }
    return {
      scope: data.scope,
      position,
      drafts: [...drafts.values()].filter((d) => data.known[d.id] !== d.revision),
      removed: Object.keys(data.known).filter((id) => !drafts.has(id)),
    };
  });
}
