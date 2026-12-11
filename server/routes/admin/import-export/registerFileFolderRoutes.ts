// Extracted from ./files.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { sendBoundedList } from "../../../lib/sqlListPage";
import { requireAuth, requireNonPOS } from "../../../auth";
import { storedFiles, fileFolders } from "@shared/schema";
import { eq, and, desc, asc, count } from "drizzle-orm";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";

// The handlers parseInt the id and answer 404 for anything that matches no row.
const folderNameBody = z.strictObject({ name: z.string().nullable().optional() });

const createFolderInput = { query: emptyQuery, body: folderNameBody } satisfies RequestSchemas;

const updateFolderInput = { params: stringIdParams, query: emptyQuery, body: folderNameBody } satisfies RequestSchemas;

export const deleteByIdInput = { params: stringIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerFileFolderRoutes(app: Express) {
  app.get("/api/file-folders", requireAuth, async (req: import("express").Request, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (!companyId) return res.status(400).json({ message: "No company context" });
      const folders = await db
        .select()
        .from(fileFolders)
        .where(eq(fileFolders.companyId, companyId))
        .orderBy(asc(fileFolders.name));
      res.json(folders);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.post(
    "/api/file-folders",
    requireAuth,
    requireNonPOS,
    validateRequest(createFolderInput),
    async (req: import("express").Request, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        if (!companyId) return res.status(400).json({ message: "No company context" });
        const { name } = req.body;
        if (!name?.trim()) return res.status(400).json({ message: "Folder name required" });
        const [folder] = await db.insert(fileFolders).values({ companyId, name: name.trim() }).returning();
        res.json(folder);
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.patch(
    "/api/file-folders/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(updateFolderInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const folderId = parseInt(req.params.id);
        const { name } = req.body;
        if (!name?.trim()) return res.status(400).json({ message: "Folder name required" });
        const [updated] = await db
          .update(fileFolders)
          .set({ name: name.trim() })
          .where(and(eq(fileFolders.id, folderId), eq(fileFolders.companyId, companyId)))
          .returning();
        if (!updated) return res.status(404).json({ message: "Folder not found" });
        res.json(updated);
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.delete(
    "/api/file-folders/:id",
    requireAuth,
    requireNonPOS,
    validateRequest(deleteByIdInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const folderId = parseInt(req.params.id);
        const filesInFolder = await db
          .select({ id: storedFiles.id })
          .from(storedFiles)
          .where(and(eq(storedFiles.companyId, companyId), eq(storedFiles.folderId, folderId)));
        if (filesInFolder.length > 0) {
          return res.status(409).json({
            message: `Folder has ${filesInFolder.length} file(s). Move or delete them first.`,
            fileCount: filesInFolder.length,
          });
        }
        const [deleted] = await db
          .delete(fileFolders)
          .where(and(eq(fileFolders.id, folderId), eq(fileFolders.companyId, companyId)))
          .returning({ id: fileFolders.id });
        if (!deleted) return res.status(404).json({ message: "Folder not found" });
        res.json({ message: "Folder deleted" });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── File Storage ─────────────────────────────────────────────
  app.get("/api/files", requireAuth, async (req: import("express").Request, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      if (!companyId) return res.status(400).json({ message: "No company context" });
      const scope = eq(storedFiles.companyId, companyId);
      const pageOfFiles = (limit: number, offset: number) =>
        db
          .select({
            id: storedFiles.id,
            folderId: storedFiles.folderId,
            fileName: storedFiles.fileName,
            displayName: storedFiles.displayName,
            fileType: storedFiles.fileType,
            fileSize: storedFiles.fileSize,
            description: storedFiles.description,
            uploadedBy: storedFiles.uploadedBy,
            uploadedAt: storedFiles.uploadedAt,
          })
          .from(storedFiles)
          .where(scope)
          .orderBy(desc(storedFiles.uploadedAt), desc(storedFiles.id))
          .limit(limit)
          .offset(offset);
      return await sendBoundedList(req, res, {
        rows: pageOfFiles,
        count: async () => (await db.select({ n: count() }).from(storedFiles).where(scope))[0]?.n ?? 0,
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
