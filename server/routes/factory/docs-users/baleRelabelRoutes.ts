/**
 * factoryDocsUsersRoutes: FactoryBaleRelabel endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { baleRecodeSessions, baleRecodeItems } from "@shared/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { validateRequest } from "../../../lib/validateRequest";
import { registerBaleRelabelValidateRoute } from "./registerBaleRelabelValidateRoute";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  applyRelabelInput,
  listRefs,
  applyRelabelTx,
  BaleRelabelRefusal,
} from "../../../services/factory/docs-users/applyBaleRelabel";

export function registerFactoryBaleRelabelRoutes(app: Express) {
  // ─────────────────────────────────────────────────────
  // BALE RELABELING  (validate → apply → audit history)
  // ─────────────────────────────────────────────────────

  registerBaleRelabelValidateRoute(app);

  /** POST /api/factory/bales/relabel/apply
   *  Atomically reassigns reference codes and records audit.
   */
  app.post(
    "/api/factory/bales/relabel/apply",
    requireAuth,
    validateRequest(applyRelabelInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const userId: string | null = req.session.userId || null;

        const { rows, printFormat, designColor, filename } = req.body;
        if (!Array.isArray(rows) || rows.length === 0) {
          return res.status(400).json({ message: "rows array is required" });
        }

        const validRows = rows.filter((r) => String(r.currentRef || "").trim());
        if (validRows.length === 0) return res.status(400).json({ message: "No valid rows to apply" });
        const refCodes: string[] = validRows.map((r) => String(r.currentRef).trim());

        // Same rule as validate: a reference may appear only once per upload.
        const dupes = [...new Set(refCodes.filter((ref, i) => refCodes.indexOf(ref) !== i))];
        if (dupes.length > 0) {
          return res
            .status(400)
            .json({ message: `Duplicate in upload: ${listRefs(dupes)}`, code: "BALE_RELABEL_DUPLICATE_REF" });
        }

        const result = await db.transaction((tx) =>
          applyRelabelTx(tx, {
            companyId,
            userId,
            refCodes,
            printFormat,
            designColor,
            filename,
            totalRows: rows.length,
          })
        );

        res.json(result);
      } catch (error: unknown) {
        if (error instanceof BaleRelabelRefusal) {
          return res.status(error.status).json({ message: error.message, code: error.code });
        }
        sendHttpError(res, error);
      }
    }
  );

  /** GET /api/factory/bales/relabel/sessions
   *  Recent relabeling history for the company.
   */
  app.get("/api/factory/bales/relabel/sessions", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const sessions = await db
        .select()
        .from(baleRecodeSessions)
        .where(eq(baleRecodeSessions.companyId, companyId))
        .orderBy(desc(baleRecodeSessions.createdAt))
        .limit(10);

      // attach items counts
      const sessionIds = sessions.map((s) => s.id);
      const itemsBySession: Record<number, (typeof baleRecodeItems.$inferSelect)[]> = {};
      if (sessionIds.length > 0) {
        const items = await db.select().from(baleRecodeItems).where(inArray(baleRecodeItems.sessionId, sessionIds));
        for (const item of items) {
          if (!itemsBySession[item.sessionId]) itemsBySession[item.sessionId] = [];
          itemsBySession[item.sessionId].push(item);
        }
      }

      const enriched = sessions.map((s) => ({
        ...s,
        items: itemsBySession[s.id] || [],
      }));

      res.json(enriched);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  // ─── Factory Employees ────────────────────────────────────────────────────────

  // GET /api/factory/employees - list employees (employeeType = "Employee") for current company
}
