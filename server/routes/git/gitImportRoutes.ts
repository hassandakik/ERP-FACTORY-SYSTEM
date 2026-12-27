/**
 * GIT routes - Excel templates, the bulk container import, and its undo.
 *
 * Registered by ./index.ts in the same order as the original single file;
 * Express resolves first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { containers } from "../../../shared/schema";
import { eq } from "drizzle-orm";
import { deleteImportUndoTx, lockImportUndoTx, lockTrackingImportsTx } from "../../services/importUndoSnapshots";
import { registerGitImportTemplateRoutes } from "./registerGitImportTemplateRoutes";
import { registerGitExcelImportRoutes } from "./registerGitExcelImportRoutes";
import { apiError } from "@shared/i18n/serverMessages";

export function registerGitImportRoutes(app: Express) {
  registerGitImportTemplateRoutes(app);
  registerGitExcelImportRoutes(app);
  registerGitImportUndoRoutes(app);
}

// The handler keeps its "importId required" check.
const importUndoInput = {
  query: emptyQuery,
  body: z.strictObject({ importId: z.string().optional() }),
} satisfies RequestSchemas;

function registerGitImportUndoRoutes(app: Express) {
  // ─── Undo last Excel import ───────────────────────────────────────────────
  app.post(
    "/api/git/containers/import-excel/undo",
    requireAuth,
    requireRole("Admin", "Owner", "Developer"),
    validateRequest(importUndoInput),
    async (req: import("express").Request, res: import("express").Response) => {
      try {
        const { importId } = req.body ?? {};
        if (!importId || typeof importId !== "string") {
          return res.status(400).json({ message: "importId required" });
        }
        const outcome = await db.transaction(async (tx) => {
          await lockTrackingImportsTx(tx, "git-containers");
          const snap = await lockImportUndoTx(tx, importId, "git-containers");
          if (!snap) return "missing";
          if (snap.companyId !== req.session.currentCompanyId) return "other-company";
          let reverted = 0;
          // Newest first: a container listed twice in the sheet goes back to its value before the import.
          for (const change of [...snap.changes].reverse()) {
            if (Object.keys(change.prevData).length === 0) continue;
            await tx.update(containers).set(change.prevData).where(eq(containers.id, change.id));
            reverted++;
          }
          await deleteImportUndoTx(tx, importId);
          return { reverted };
        });
        if (outcome === "missing") {
          return res
            .status(404)
            .json({ message: "Undo data not found — it may have expired (2 hr limit) or already been used." });
        }
        if (outcome === "other-company") return res.status(403).json(apiError("ROLE_FORBIDDEN"));
        res.json(outcome);
      } catch (err: unknown) {
        logger.error("[GIT import undo]", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}
