import { and, asc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { systemSettings, userCompanyRoles, users } from "@shared/schema";
import { CUSTOM_BASE, customTypeError, type TypeDirectory, type CustomUserType } from "@shared/customUserTypes";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { directoryKey, parseDirectory, type typeEditSchema } from "./customUserTypes";
import { invalidatePermissionCache } from "./permissionMapCache";
import { writeAuditEvent } from "../audit";

type Edit = z.infer<typeof typeEditSchema>;
type Person = { id: number; username: string; userId: string };

async function peopleFor(executor: DatabaseOrTransaction, companyId: number, lock = false) {
  const query = executor
    .select({ id: userCompanyRoles.id, username: users.username, userId: users.id })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.role, CUSTOM_BASE)))
    .orderBy(asc(userCompanyRoles.id));
  return lock ? query.for("update", { of: userCompanyRoles }) : query;
}

function activeDirectory(value: string | null, eligible: Set<number>) {
  const directory = parseDirectory(value);
  for (const item of directory.types) item.members = item.members.filter((id) => eligible.has(id));
  return directory;
}

function emptyDirectory(): TypeDirectory {
  return { revision: 0, types: [] };
}

export async function readCustomTypes(companyId: number, actor?: string) {
  const [row] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, directoryKey(companyId)));
  const members = await peopleFor(db, companyId);
  const people = members.filter((person) => person.userId !== actor).map(({ id, username }) => ({ id, username }));
  const directory = row ? activeDirectory(row.value, new Set(people.map((p) => p.id))) : emptyDirectory();
  return { companyId, people, ...directory };
}

function validateEdit({
  input,
  directory,
  eligible,
  old,
  targets,
  actor,
}: {
  input: Edit;
  directory: TypeDirectory;
  eligible: Set<number>;
  old: CustomUserType | undefined;
  targets: Person[];
  actor: string;
}) {
  if (directory.revision !== input.revision) return "User types changed. Reload before editing.";
  if (targets.some((person) => person.userId === actor)) return "Cannot change your own access.";
  if (input.remove) return !old || old.members.length ? "Unassign all members before deleting this type." : null;
  return customTypeError(directory, input.entry, eligible);
}

async function retireSessions(tx: DbTransaction, companyId: number, targets: Person[]) {
  if (!targets.length) return;
  await tx.execute(sql`DELETE FROM session WHERE sess->>'currentCompanyId' = ${String(companyId)}
        AND sess->>'userId' IN (${sql.join(
          targets.map((person) => sql`${person.userId}`),
          sql`, `
        )})`);
}

async function persistEdit(tx: DbTransaction, input: Edit, actor: string, username: string) {
  const { companyId, entry, remove } = input;
  const key = directoryKey(companyId);
  await tx
    .insert(systemSettings)
    .values({ key, value: JSON.stringify(emptyDirectory()) })
    .onConflictDoNothing();
  const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.key, key)).for("update");
  const people = await peopleFor(tx, companyId, true);
  const eligible = new Set(people.map((p) => p.id));
  const directory = activeDirectory(row.value, eligible);
  const old = directory.types.find((type) => type.id === entry.id);
  const affected = new Set([...(old?.members ?? []), ...entry.members]);
  const targets = people.filter((person) => affected.has(person.id));
  const error = validateEdit({ input, directory, eligible, old, targets, actor });
  if (error) return error;

  directory.types = directory.types.filter((type) => type.id !== entry.id);
  if (!remove) directory.types.push(entry);
  directory.revision++;
  await tx
    .update(systemSettings)
    .set({ value: JSON.stringify(directory), updatedAt: new Date() })
    .where(eq(systemSettings.key, key));
  await writeAuditEvent(
    {
      userId: actor,
      username,
      companyId,
      action: remove ? "delete" : old ? "update" : "create",
      tableName: "system_settings",
      recordId: row.id,
      recordIdentifier: key + "/" + entry.id,
      changes: { customType: { old: old ?? null, new: remove ? null : entry } },
    },
    tx
  );
  await retireSessions(tx, companyId, targets);
  return null;
}

export async function saveCustomType(input: Edit, actor: string, username: string) {
  const error = await db.transaction((tx) => persistEdit(tx, input, actor, username));
  if (!error) invalidatePermissionCache({ companyId: input.companyId });
  return error;
}
