import { createHash } from "node:crypto";
import { eq, like, or, sql } from "drizzle-orm";
import type { Express } from "express";
import { systemSettings } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { accountRequest, mergeProformas, savedProforma } from "@shared/mhdAccount";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { requirePageAccess } from "../../lib/permissionMiddleware";
import {
  assertCompaniesAccess,
  CompanyAccessError,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { sendHttpError } from "../../lib/httpHandlers";

export function registerMhdAccount(app: Express) {
  app.post(
    "/api/reports/item-market-analysis/proformas/sync",
    requireAuth,
    requireNonPOS,
    requirePageAccess("page_sales_report"),
    async (req, res) => {
      const { userId, currentCompanyId: company, currentRole: role } = req.session;
      if (!userId || !company || !role || hasRolePermission(role, "restricted.view_only")) return res.sendStatus(403);
      const parsed = accountRequest.safeParse(req.body);
      if (!parsed.success) return res.sendStatus(400);
      const data = parsed.data;
      const scope = "mhd:v1:" + encodeURIComponent(userId) + ":" + company + ":";
      if (data.scope !== scope) return res.sendStatus(409);
      try {
        await assertCompaniesAccess(userId, [company]);
        const owner = createHash("sha256").update(userId).digest("hex").slice(0, 40);
        const prefix = "mhd:" + owner + ":" + company + ":";
        const positionKey = "mhd:" + owner + ":position";
        const result = await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${positionKey}))`);
          const rows = await tx
            .select()
            .from(systemSettings)
            .where(or(like(systemSettings.key, prefix + "%"), eq(systemSettings.key, positionKey)));
          const before = rows
            .filter((r) => r.key.startsWith(prefix))
            .map((r) => savedProforma.parse(JSON.parse(r.value!)));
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
          let position = saved ? JSON.parse(saved.value!) : null;
          if (data.position && (!data.position.initial || !saved)) {
            position = data.position.point;
            await write(positionKey, position);
          }
          return {
            scope,
            position,
            drafts: [...drafts.values()].filter((d) => data.known[d.id] !== d.revision),
            removed: Object.keys(data.known).filter((id) => !drafts.has(id)),
          };
        });
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(result);
      } catch (error) {
        if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
        return sendHttpError(res, error, { message: "Could not sync MHD proformas" });
      }
    }
  );
}
