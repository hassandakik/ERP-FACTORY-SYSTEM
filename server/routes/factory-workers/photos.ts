/**
 * factoryWorkerRoutes: FactoryWorkerPhoto endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { parseId } from "../../lib/parseId";
import { validateRequest } from "../../lib/validateRequest";
import { workerPhotoInput } from "./factoryWorkerWriteSchemas";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import { eq, and } from "drizzle-orm";
import { factoryWorkers } from "@shared/schema";

import { getFactoryCompanyId, writeDaybookEntry } from "./_helpers";
import { imageUpload, saveUploadedImage, sendUploadedImage } from "../../services/uploadedImageStore";
import { FILE_SIZE_LIMITS } from "@shared/fileSizePolicy";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerFactoryWorkerPhotoRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  // POST /api/factory/workers/:id/photo - Upload photo
  app.post(
    "/api/factory/workers/:id/photo",
    requireAuth,
    imageUpload(FILE_SIZE_LIMITS.image).single("photo"),
    validateRequest(workerPhotoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        if (!req.file) return res.status(400).json({ message: "No photo uploaded" });

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const file = req.file;
        const updated = await db.transaction(async (tx) => {
          const [worker] = await tx
            .select({ id: factoryWorkers.id })
            .from(factoryWorkers)
            .where(and(eq(factoryWorkers.id, id), eq(factoryWorkers.companyId, companyId)));
          if (!worker) return null;
          const stored = await saveUploadedImage(tx, companyId, "workers", file);
          const [row] = await tx
            .update(factoryWorkers)
            .set({ photoUrl: `/api/factory/uploads/workers/${stored}`, updatedAt: new Date() })
            .where(and(eq(factoryWorkers.id, id), eq(factoryWorkers.companyId, companyId)))
            .returning();
          return row;
        });

        if (!updated) return res.status(404).json({ message: "Worker not found" });

        const today = getClientDate(req);
        await writeDaybookEntry(db, {
          companyId,
          txDate: today,
          txType: "WORKER_PHOTO_UPLOADED",
          referenceId: updated.id,
          referenceTable: "factory_workers",
          description: `Photo uploaded for worker: ${updated.fullName}`,
          createdBy: req.session.userId ?? undefined,
        });

        res.json(updated);
      } catch (error: unknown) {
        logger.error("Error uploading worker photo:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // GET /api/factory/uploads/workers/:filename - Serve worker photos
  app.get("/api/factory/uploads/workers/:filename", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getFactoryCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      await sendUploadedImage(res, companyId, "workers", req.params.filename);
    } catch (error: unknown) {
      logger.error("Error serving worker photo:", { error: error });
      sendHttpError(res, error);
    }
  });
}
