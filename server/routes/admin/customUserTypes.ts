import type { Request, Response } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { systemSettings, userCompanyRoles, users } from "@shared/schema";
import { CUSTOM_BASE, customTypeError, type TypeDirectory } from "@shared/customUserTypes";
import { db, type DatabaseOrTransaction } from "../../db";
import { directoryKey, parseDirectory, typeEditSchema } from "../../services/security/customUserTypes";
import { invalidatePermissionCache } from "../../services/security/permissionMapCache";
import { logAudit } from "../helpers/_helpers";

async function peopleFor(executor: DatabaseOrTransaction, companyId: number, lock = false) {
  const query = executor.select({ id: userCompanyRoles.id, username: users.username, userId: users.id })
    .from(userCompanyRoles).innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.role, CUSTOM_BASE)))
    .orderBy(asc(userCompanyRoles.id));
  return lock ? query.for("update", { of: userCompanyRoles }) : query;
}

function activeDirectory(value: string | null, eligible: Set<number>) {
  const directory = parseDirectory(value);
  for (const item of directory.types) item.members = item.members.filter((id) => eligible.has(id));
  return directory;
}

export async function readTypes(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId || String(companyId) !== req.query.companyId) {
    return res.status(409).json({ message: "Reload the selected company." });
  }
  const [row] = await db.select().from(systemSettings).where(eq(systemSettings.key, directoryKey(companyId)));
  const members = await peopleFor(db, companyId);
  const people = members.filter((person) => person.userId !== req.session.userId)
    .map(({ id, username }) => ({ id, username }));
  const directory = row ? activeDirectory(row.value, new Set(people.map((p) => p.id))) : emptyDirectory();
  return res.set("Cache-Control", "no-store").json({ companyId, people, ...directory });
}

function emptyDirectory(): TypeDirectory {
  return { revision: 0, types: [] };
}

export async function writeTypes(req: Request, res: Response) {
  const { companyId, revision, entry, remove } = typeEditSchema.parse(req.body.customType);
  const actor = req.session.userId;
  if (!actor || companyId !== req.session.currentCompanyId) {
    return res.status(409).json({ message: "Reload the selected company." });
  }
  const key = directoryKey(companyId);
  const message = await db.transaction(async (tx) => {
    await tx.insert(systemSettings).values({ key, value: JSON.stringify(emptyDirectory()) }).onConflictDoNothing();
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.key, key)).for("update");
    const people = await peopleFor(tx, companyId, true);
    const eligible = new Set(people.map((p) => p.id));
    const directory = activeDirectory(row.value, eligible);
    if (directory.revision !== revision) return "User types changed. Reload before editing.";
    const old = directory.types.find((type) => type.id === entry.id);
    const affected = new Set([...(old?.members ?? []), ...entry.members]);
    const targets = people.filter((person) => affected.has(person.id));
    if (targets.some((person) => person.userId === actor)) return "Cannot change your own access.";
    if (remove && (!old || old.members.length)) return "Unassign all members before deleting this type.";
    const error = customTypeError(directory, entry, eligible);
    if (!remove && error) return error;

    directory.types = directory.types.filter((type) => type.id !== entry.id);
    if (!remove) directory.types.push(entry);
    directory.revision++;
    await tx.update(systemSettings).set({ value: JSON.stringify(directory), updatedAt: new Date() })
      .where(eq(systemSettings.key, key));
    await logAudit({
      userId: actor, username: req.session.username || "unknown", companyId,
      action: remove ? "delete" : old ? "update" : "create",
      tableName: "system_settings", recordId: row.id, recordIdentifier: key + "/" + entry.id,
      changes: { customType: { old: old ?? null, new: remove ? null : entry } },
    }, tx);
    if (targets.length) {
      await tx.execute(sql`DELETE FROM session WHERE sess->>'currentCompanyId' = ${String(companyId)}
        AND sess->>'userId' IN (${sql.join(targets.map((p) => sql`${p.userId}`), sql`, `)})`);
    }
    return null;
  });
  if (message) return res.status(409).json({ message });
  invalidatePermissionCache({ companyId });
  return res.json({ revision: revision + 1 });
}
