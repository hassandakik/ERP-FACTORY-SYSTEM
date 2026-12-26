import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, NextFunction, Request, Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { propertyUnitDocuments, propertyUnits } from "@shared/schema";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { logger } from "../../lib/logger";
import { emptyQuery, idParams, positiveIntParam, validateRequest, validatedInput } from "../../lib/validateRequest";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { mayDeleteRentalRecords } from "./rentalRoutePermissions";
import { logAudit } from "../helpers/_helpers";
import type { RentalModule } from "./shared";
import {
  isRentalDocumentPreviewable,
  rentalDocumentFileName,
  rentalDocumentFileType,
  RENTAL_DOCUMENT_MAX_BYTES,
} from "./rentalDocumentFiles";

const docs = propertyUnitDocuments;
const metadata = {
  id: docs.id,
  displayName: docs.displayName,
  originalName: docs.originalName,
  fileType: docs.fileType,
  sizeBytes: docs.sizeBytes,
  createdAt: docs.createdAt,
  updatedAt: docs.updatedAt,
};
const documentParams = z.strictObject({ id: positiveIntParam, docId: positiveIntParam });
const uploadBody = z.strictObject({
  displayName: z.string().trim().max(200).optional(),
  clientRequestId: z.string().optional(),
});
const listInput = { params: idParams, query: emptyQuery };
const uploadInput = { ...listInput, body: uploadBody };
const replaceInput = { params: documentParams, query: emptyQuery, body: uploadBody };
const deleteInput = {
  params: documentParams,
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ clientRequestId: z.string().optional() })]),
};
const fileInput = {
  params: documentParams,
  query: z.strictObject({ download: z.literal("1").optional() }),
};

function documentScope(companyId: number, module: RentalModule, unitId: number, docId?: number) {
  return and(
    eq(docs.companyId, companyId),
    eq(docs.module, module),
    eq(docs.unitId, unitId),
    docId === undefined ? undefined : eq(docs.id, docId)
  );
}

async function ownedUnit(companyId: number, module: RentalModule, id: number) {
  const [unit] = await db
    .select({ id: propertyUnits.id })
    .from(propertyUnits)
    .where(and(eq(propertyUnits.id, id), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module)));
  return unit;
}

function mayEdit(role: string) {
  return !isExistingRecordReadOnlyRole(role) && !hasRolePermission(role, "pos.terminal");
}

async function rentalDocumentUpload(req: Request, res: Response, next: NextFunction) {
  try {
    // Reject unauthorized writers before allocating upload buffers.
    const context = await getActiveCompanyPermissionContext(req);
    if (!mayEdit(context.role)) return res.status(403).json({ message: "Document changes are not permitted." });
    // Capture the authorized company before Multer creates its own asynchronous resources.
    const currentScope = getDatabaseScopeRuntimeContext();
    if (currentScope?.kind === "tenant" && currentScope.companyId !== context.companyId) {
      return res.status(403).json({ message: "Upload company scope does not match the active company." });
    }
    const tenantScope = currentScope?.kind === "tenant" ? currentScope : createTenantDatabaseScope(context.companyId);
    const multer = (await import("multer")).default;
    multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: RENTAL_DOCUMENT_MAX_BYTES, files: 1, fields: 1, fieldSize: 1024, parts: 3 },
    }).single("file")(req, res, (error: unknown) => {
      if (error) return res.status(400).json({ message: "Upload one valid file, maximum 25 MB." });
      runWithDatabaseScopeRuntimeContext(tenantScope, () => next());
    });
  } catch (error) {
    fail(res, error);
  }
}

function fail(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError)
    return res.status(error.status).json({ message: error.message, code: error.code });
  // Never log file bytes or the SQL parameters holding them.
  logger.error("Rental document operation failed");
  return res.status(500).json({ message: "Document operation failed. Please try again." });
}

function uploadedFile(req: Request) {
  if (!req.file) return null;
  const originalName = rentalDocumentFileName(req.file.originalname);
  const fileType = rentalDocumentFileType(originalName, req.file.buffer);
  if (!originalName || !fileType) return null;
  return {
    originalName,
    fileType,
    sizeBytes: req.file.buffer.length,
    fileData: req.file.buffer.toString("base64"),
  };
}

export function registerRentalUnitDocumentRoutes(app: Express, module: RentalModule, urlPrefix: string) {
  const base = `${urlPrefix}/units/:id/documents`;

  app.get(base, requireAuth, validateRequest(listInput), async (req, res) => {
    try {
      const context = await getActiveCompanyPermissionContext(req);
      const {
        params: { id },
      } = validatedInput(req, listInput);
      if (!(await ownedUnit(context.companyId, module, id))) return res.status(404).json({ message: "Unit not found" });
      const documents = await db
        .select(metadata)
        .from(docs)
        .where(documentScope(context.companyId, module, id))
        .orderBy(desc(docs.createdAt), desc(docs.id));
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({
        documents,
        canEdit: mayEdit(context.role),
        canDelete: mayEdit(context.role) && mayDeleteRentalRecords(context.role, context.canDeleteRecords),
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.post(base, requireAuth, rentalDocumentUpload, validateRequest(uploadInput), async (req, res) => {
    try {
      const context = await getActiveCompanyPermissionContext(req);
      const {
        params: { id },
        body,
      } = validatedInput(req, uploadInput);
      if (!(await ownedUnit(context.companyId, module, id))) return res.status(404).json({ message: "Unit not found" });
      const file = uploadedFile(req);
      if (!file) return res.status(400).json({ message: "Unsupported, empty, invalid, or oversized file." });
      const displayName = body.displayName || file.originalName.slice(0, 200);
      const saved = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(docs)
          .values({
            ...file,
            displayName,
            companyId: context.companyId,
            module,
            unitId: id,
          })
          .returning(metadata);
        await logAudit(
          {
            userId: context.userId,
            username: req.session.username || "unknown",
            companyId: context.companyId,
            action: "create",
            tableName: "property_unit_documents",
            recordId: row.id,
            recordIdentifier: displayName,
            changes: { unitId: { old: null, new: id } },
          },
          tx
        );
        return row;
      });
      return res.status(201).json(saved);
    } catch (error) {
      return fail(res, error);
    }
  });

  // Replacing metadata and bytes in one UPDATE preserves the old file on failure.
  app.put(`${base}/:docId`, requireAuth, rentalDocumentUpload, validateRequest(replaceInput), async (req, res) => {
    try {
      const context = await getActiveCompanyPermissionContext(req);
      const {
        params: { id, docId },
        body,
      } = validatedInput(req, replaceInput);
      if (!(await ownedUnit(context.companyId, module, id))) return res.status(404).json({ message: "Unit not found" });
      const file = uploadedFile(req);
      if (!file) return res.status(400).json({ message: "Unsupported, empty, invalid, or oversized file." });
      const saved = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(docs)
          .set({
            ...file,
            ...(body.displayName ? { displayName: body.displayName } : {}),
            updatedAt: new Date(),
          })
          .where(documentScope(context.companyId, module, id, docId))
          .returning(metadata);
        if (!row) return null;
        await logAudit(
          {
            userId: context.userId,
            username: req.session.username || "unknown",
            companyId: context.companyId,
            action: "update",
            tableName: "property_unit_documents",
            recordId: row.id,
            recordIdentifier: row.displayName,
            changes: { replacement: { old: null, new: file.originalName } },
          },
          tx
        );
        return row;
      });
      if (!saved) return res.status(404).json({ message: "Document not found" });
      return res.json(saved);
    } catch (error) {
      return fail(res, error);
    }
  });

  app.delete(`${base}/:docId`, requireAuth, validateRequest(deleteInput), async (req, res) => {
    try {
      const context = await getActiveCompanyPermissionContext(req);
      if (!mayEdit(context.role) || !mayDeleteRentalRecords(context.role, context.canDeleteRecords))
        return res.status(403).json({ message: "Document deletion is not permitted." });
      const {
        params: { id, docId },
      } = validatedInput(req, deleteInput);
      if (!(await ownedUnit(context.companyId, module, id))) return res.status(404).json({ message: "Unit not found" });
      const removed = await db.transaction(async (tx) => {
        const [row] = await tx
          .delete(docs)
          .where(documentScope(context.companyId, module, id, docId))
          .returning(metadata);
        if (!row) return null;
        await logAudit(
          {
            userId: context.userId,
            username: req.session.username || "unknown",
            companyId: context.companyId,
            action: "delete",
            tableName: "property_unit_documents",
            recordId: row.id,
            recordIdentifier: row.displayName,
            changes: { unitId: { old: id, new: null } },
          },
          tx
        );
        return row.id;
      });
      if (!removed) return res.status(404).json({ message: "Document not found" });
      return res.json({ ok: true });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.get(`${base}/:docId/file`, requireAuth, validateRequest(fileInput), async (req, res) => {
    try {
      const context = await getActiveCompanyPermissionContext(req);
      const {
        params: { id, docId },
        query,
      } = validatedInput(req, fileInput);
      if (!(await ownedUnit(context.companyId, module, id))) return res.status(404).json({ message: "Unit not found" });
      const [row] = await db
        .select({
          originalName: docs.originalName,
          fileType: docs.fileType,
          fileData: docs.fileData,
          sizeBytes: docs.sizeBytes,
        })
        .from(docs)
        .where(documentScope(context.companyId, module, id, docId));
      if (!row) return res.status(404).json({ message: "Document not found" });
      const file = Buffer.from(row.fileData, "base64");
      if (file.length !== row.sizeBytes || !file.length) {
        return res.status(500).json({ message: "Stored file failed its size check. Contact an administrator." });
      }
      const inline = !query.download && isRentalDocumentPreviewable(row.fileType);
      res.attachment(row.originalName);
      if (inline) {
        const disposition = String(res.getHeader("Content-Disposition"));
        res.setHeader("Content-Disposition", disposition.replace(/^attachment/, "inline"));
      }
      res.setHeader("Content-Type", inline ? row.fileType : "application/octet-stream");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      return res.send(file);
    } catch (error) {
      return fail(res, error);
    }
  });
}
