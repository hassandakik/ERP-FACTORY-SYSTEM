/**
 * Whether the person behind an offline entry may still write in its company,
 * read from the cloud's CURRENT access when the entry arrives, not from what
 * the PC allowed when it was made.
 */
import type { PoolClient } from "pg";
import { NO_BACK_OFFICE_WRITE_ROLES, READ_ONLY_ROLES } from "@shared/roleGroups";
import { Phase9EventConflict } from "./cloudEventStore.mjs";

type Queryable = Pick<PoolClient, "query">;

interface ActorEvent {
  actorUserId: string;
  companyId: number;
}

/** The person's role, or a refusal when their access ended, is view only, or their role is in `refused`. */
async function writingActorRole(client: Queryable, event: ActorEvent, refused: ReadonlySet<string>): Promise<string> {
  const access = await client.query(
    `SELECT u.active, r.role, r.pos_view_only
       FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  const row = access.rows[0];
  if (!row || row.active !== true) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId });
  }
  const role = String(row.role);
  if (row.pos_view_only === true || refused.has(role)) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", { actorUserId: event.actorUserId, role });
  }
  return role;
}

/** For live routes that POS users may not use. Returns the role. */
export function backOfficeActorRole(client: Queryable, event: ActorEvent): Promise<string> {
  return writingActorRole(client, event, NO_BACK_OFFICE_WRITE_ROLES);
}

/** For live routes that POS users may not use. */
export async function authorizeBackOfficeActor(client: Queryable, event: ActorEvent): Promise<void> {
  await backOfficeActorRole(client, event);
}

/** For live routes that POS users may use too. */
export async function authorizeWritingActor(client: Queryable, event: ActorEvent): Promise<void> {
  await writingActorRole(client, event, READ_ONLY_ROLES);
}
