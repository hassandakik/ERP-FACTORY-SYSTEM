import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { requireAuth } from "../../auth";
import { logger } from "../../lib/logger";
import { emptyQuery, idParams, positiveIntParam, validateRequest, validatedInput } from "../../lib/validateRequest";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import {
  createTenantDatabaseScope,
  getDatabaseScopeRuntimeContext,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { mayDeleteRentalRecords } from "./rentalRoutePermissions";
import {
  createRentalUnitDocument,
  deleteRentalUnitDocument,
  listRentalUnitDocuments,
  ownedUnit,
  readRentalUnitDocumentFile,
  replaceRentalUnitDocument,
  type RentalDocumentActor,
} from "../../services/rental/rentalUnitDocuments";
import type { RentalModule } from "./shared";
import {
  isRentalDocumentPreviewable,
  rentalDocumentFileName,
  rentalDocumentFileType,
  RENTAL_DOCUMENT_MAX_BYTES,
} from "./rentalDocumentFiles";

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
  if (replyToPermissionContextError(res, error)) return;
  // Never log file bytes or the SQL parameters holding them.
  logger.error("Rental document operation failed");
  return res.status(500).json({ message: "Document operation failed. Please try again." });
}

function actorOf(
  req: Request,
  context: Awaited<ReturnType<typeof getActiveCompanyPermissionContext>>
): RentalDocumentActor {
  return { userId: context.userId, companyId: context.companyId, username: req.session.username || "unknown" };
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
      const documents = await listRentalUnitDocuments(context.companyId, module, id);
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
      const saved = await createRentalUnitDocument(actorOf(req, context), module, id, file, displayName);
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
      const saved = await replaceRentalUnitDocument(
        actorOf(req, context),
        module,
        { id, docId },
        file,
        body.displayName
      );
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
      const removed = await deleteRentalUnitDocument(actorOf(req, context), module, id, docId);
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
      const row = await readRentalUnitDocumentFile(context.companyId, module, id, docId);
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
