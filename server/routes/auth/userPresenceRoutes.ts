/**
 * User-presence routes.
 *
 * Active-user presence tracking (list, heartbeat/update, per-user status and
 * activity, clear, and leave).
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { getAuthenticatedUserId, getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq, and, desc, gt, ne, notExists, sql } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { broadcast } from "../../wsServer";
import {
  companies,
  factoryUserProfiles,
  userActivityLog,
  userCompanyRoles,
  userPresence,
  users,
  updatePresenceSchema,
} from "@shared/schema";
import { installPresenceMaintenance } from "../../services/presenceMaintenance";
import { assertScreenFeedTenantAccess } from "../../services/screenFeedTenantGate";

const PRESENCE_ROLES = new Set(["Admin", "Owner", "Manager", "Developer"]);

function sessionCompanyId(req: Request): number | null {
  const companyId = Number(req.session.currentCompanyId);
  return Number.isInteger(companyId) && companyId > 0 ? companyId : null;
}

function broadcastPresenceChange(companyId: number | null): void {
  if (!companyId) return;
  // Presence lists are company-scoped, so only sockets for the affected tenant
  // are woken. A route change in one company no longer causes every admin
  // client in the ERP to refetch its active-user list.
  broadcast({ type: "invalidate", topics: ["presence"] }, { companyId });
}

async function authorizePresenceDetail(
  req: Request,
  res: Response,
  watchedUserId: string
): Promise<{
  role: string;
  companyId: number;
} | null> {
  const role = req.session.currentRole || "";
  if (!PRESENCE_ROLES.has(role)) {
    res.status(403).json({ message: "Access denied." });
    return null;
  }

  const gate = await assertScreenFeedTenantAccess({
    controllerRole: role,
    controllerCompanyId: sessionCompanyId(req),
    watchedUserId,
  });
  if (!gate.allowed) {
    res.status(gate.status).json({ message: gate.message });
    return null;
  }

  return { role, companyId: gate.companyId };
}

// Heartbeat / route change from client/src/hooks/use-presence.ts; `type` defaults to "heartbeat".
const updatePresenceInput = { query: emptyQuery, body: updatePresenceSchema.strict() } satisfies RequestSchemas;
const clearPresenceInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;
// Public sendBeacon on unload. Tolerates a missing body: the session may already be ending.
const leavePresenceInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      action: z.unknown().optional(), // sent by client/src/hooks/use-presence.ts; not used
    })
    .optional(),
} satisfies RequestSchemas;

export function registerUserPresenceRoutes(app: Express) {
  installPresenceMaintenance();

  // GET: Fetch active users for the selected company. Stale-row deletion is
  // scheduled centrally; this request is now SELECT-only.
  app.get("/api/user-presence", requireAuth, async (req, res) => {
    const userRole = req.session.currentRole;
    // This deliberately separate response view exposes only names and companies,
    // never session IDs, page paths, activity history or remote-support controls.
    // The existing selected-company presence and Watch endpoints remain unchanged.
    if (req.query.view === "global-summary") {
      res.setHeader("Cache-Control", "no-store");
      if (!hasRolePermission(userRole, "system.admin")) {
        return res.status(403).json({ message: "Access denied. Administrator or Developer role required." });
      }

      try {
        const rows = await loadRows(userRole);

        rows.sort(
          (a, b) =>
            (a.name ?? "").localeCompare(b.name ?? "") || (a.companyName ?? "").localeCompare(b.companyName ?? "")
        );
        return res.json(rows);
      } catch (error: unknown) {
        logger.error("[Presence] Error fetching global active-user summary:", { error: getErrorMessage(error) });
        return res.status(500).json({ message: "Unable to load active users." });
      }
    }

    if (!userRole || !PRESENCE_ROLES.has(userRole)) {
      return res.status(403).json({ message: "Access denied. Admin, Owner, or Manager role required." });
    }

    try {
      const companyId = sessionCompanyId(req);
      if (!companyId) return res.json([]);

      const activeUsers = await loadActiveUsers(companyId);

      res.json(activeUsers);
    } catch (error: unknown) {
      logger.error("[Presence] Error fetching active users:", { error: getErrorMessage(error) });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // PATCH: Update user presence (heartbeat / route change). The request returns
  // immediately; writes remain best-effort. Route changes publish a tenant-
  // scoped invalidation and activity retention is handled by the scheduler.
  app.patch("/api/user-presence", requireAuth, validateRequest(updatePresenceInput), async (req, res) => {
    const { route, type } = validatedInput(req, updatePresenceInput).body;
    const sessionId = req.sessionID;
    const userId = getAuthenticatedUserId(req);
    const username = req.user?.username ?? "";
    const companyId = sessionCompanyId(req);
    const sessionCompanyName = req.session.currentCompanyName || null;
    const role = req.session.currentRole || null;

    res.status(204).end();

    void (async () => {
      let companyName = sessionCompanyName as string | null;
      if (!companyName && companyId) {
        const [companyRow] = await db
          .select({ name: companies.name })
          .from(companies)
          .where(eq(companies.id, companyId))
          .limit(1);
        companyName = companyRow?.name ?? null;

        if (companyName) {
          req.session.currentCompanyName = companyName;
          req.session.save((error) => {
            if (error) {
              logger.warn("[Presence] Could not persist repaired company name in session.", {
                error: getErrorMessage(error),
                userId,
                companyId,
              });
            }
          });
        }
      }

      await loadDbInsert(sessionId, userId, username, route, companyId, companyName, role);

      if (type === "route_change") {
        await db.insert(userActivityLog).values({
          userId,
          username,
          companyId,
          companyName,
          route,
        });
        broadcastPresenceChange(companyId);
      }
    })().catch((error: unknown) => {
      logger.error("[Presence] Heartbeat processing error:", { error: getErrorMessage(error) });
    });
  });

  // GET: Fetch a single user's current presence for the Watch panel. The same
  // tenant gate as frame access applies, so Admin/Owner/Manager can see history
  // only for users active in their selected company; Developer keeps support
  // access across companies.
  app.get("/api/user-presence/:userId", requireAuth, async (req, res) => {
    try {
      const access = await authorizePresenceDetail(req, res, req.params.userId);
      if (!access) return;

      const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000);
      const whereClause = hasRolePermission(access.role, "system.developer")
        ? and(eq(userPresence.userId, req.params.userId), gt(userPresence.lastSeen, threeMinutesAgo))
        : and(
            eq(userPresence.userId, req.params.userId),
            eq(userPresence.companyId, access.companyId),
            gt(userPresence.lastSeen, threeMinutesAgo)
          );

      const rows = await db
        .select()
        .from(userPresence)
        .where(whereClause)
        .orderBy(desc(userPresence.lastSeen))
        .limit(1);
      if (!rows[0]) return res.json(null);

      res.json({
        ...rows[0],
        lastSeen: rows[0].lastSeen instanceof Date ? rows[0].lastSeen.toISOString() : String(rows[0].lastSeen),
      });
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // GET: Fetch navigation activity history for a user. Non-developer support
  // roles are restricted to the selected company, matching the frame route.
  app.get("/api/user-presence/:userId/activity", requireAuth, async (req, res) => {
    try {
      const access = await authorizePresenceDetail(req, res, req.params.userId);
      if (!access) return;

      const whereClause = hasRolePermission(access.role, "system.developer")
        ? eq(userActivityLog.userId, req.params.userId)
        : and(eq(userActivityLog.userId, req.params.userId), eq(userActivityLog.companyId, access.companyId));

      const rows = await db
        .select()
        .from(userActivityLog)
        .where(whereClause)
        .orderBy(desc(userActivityLog.occurredAt))
        .limit(50);

      res.json(
        rows.map((row) => ({
          ...row,
          occurredAt: row.occurredAt instanceof Date ? row.occurredAt.toISOString() : String(row.occurredAt),
        }))
      );
    } catch (e: unknown) {
      res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // DELETE: Clear user presence on logout — fire-and-forget, never 500.
  app.delete("/api/user-presence", requireAuth, validateRequest(clearPresenceInput), async (req, res) => {
    const sessionId = req.sessionID;
    const companyId = sessionCompanyId(req);
    res.status(204).end();
    if (sessionId) {
      db.delete(userPresence)
        .where(eq(userPresence.sessionId, sessionId))
        .then(() => broadcastPresenceChange(companyId))
        .catch((err: unknown) => logger.error("[Presence] Delete error:", { error: getErrorMessage(err) }));
    }
  });

  // POST: Handle sendBeacon leave (no auth — session may already be ending).
  app.post("/api/user-presence/leave", validateRequest(leavePresenceInput), async (req, res) => {
    const sessionId = req.sessionID;
    const companyId = sessionCompanyId(req);
    res.status(204).end();
    if (sessionId) {
      db.delete(userPresence)
        .where(eq(userPresence.sessionId, sessionId))
        .then(() => broadcastPresenceChange(companyId))
        .catch((err: unknown) => logger.error("[Presence] Leave delete error:", { error: getErrorMessage(err) }));
    }
  });
}

async function loadDbInsert(
  sessionId: string,
  userId: string,
  username: string,
  route: string,
  companyId: number | null,
  companyName: string | null,
  role: string | null
) {
  await db
    .insert(userPresence)
    .values({
      sessionId,
      userId,
      username,
      currentRoute: route,
      companyId,
      companyName,
      role,
      lastSeen: sql`now()`,
    })
    .onConflictDoUpdate({
      target: userPresence.sessionId,
      set: {
        currentRoute: route,
        companyId,
        companyName,
        role,
        lastSeen: sql`now()`,
      },
    });
}

async function loadActiveUsers(companyId: number) {
  const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000);
  const scope = and(
    gt(userPresence.lastSeen, threeMinutesAgo),
    ne(userPresence.role, "Developer"),
    eq(userPresence.companyId, companyId)
  );

  const activeUsers = await db.select().from(userPresence).where(scope).orderBy(desc(userPresence.lastSeen));
  return activeUsers;
}

async function loadRows(userRole: string | undefined) {
  const cutoff = new Date(Date.now() - 3 * 60 * 1000);
  // Match the system user administration policy: Developer identities are
  // hidden from ordinary administrators, even in other company roles.
  const hiddenDeveloper = db
    .select({ userId: userCompanyRoles.userId })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, userPresence.userId), eq(userCompanyRoles.role, "Developer")));
  const scope = and(
    gt(userPresence.lastSeen, cutoff),
    eq(users.active, true),
    hasRolePermission(userRole, "system.developer") ? undefined : notExists(hiddenDeveloper),
    hasRolePermission(userRole, "system.developer") ? undefined : sql`${userPresence.role} IS DISTINCT FROM 'Developer'`
  );
  const rows = await db
    .selectDistinctOn([userPresence.userId], {
      // Prefer the active company's real display name. Ignore blank names
      // and the legacy "User" placeholder before falling back to another profile.
      name: sql<string | null>`(
              select nullif(btrim(${factoryUserProfiles.displayName}), '')
              from ${factoryUserProfiles}
              where ${factoryUserProfiles.userId} = ${userPresence.userId}
                and lower(btrim(${factoryUserProfiles.displayName})) not in ('', 'user')
              order by case when ${factoryUserProfiles.companyId} = ${userPresence.companyId} then 0 else 1 end,
                ${factoryUserProfiles.updatedAt} desc, ${factoryUserProfiles.id} desc
              limit 1
            )`,
      companyName: sql<string | null>`coalesce(${companies.name}, ${userPresence.companyName})`,
    })
    .from(userPresence)
    .innerJoin(users, eq(users.id, userPresence.userId))
    .leftJoin(companies, eq(companies.id, userPresence.companyId))
    .where(scope)
    .orderBy(userPresence.userId, desc(userPresence.lastSeen), desc(userPresence.id));
  return rows;
}
