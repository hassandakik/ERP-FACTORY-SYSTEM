import type { Database } from "../../db";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { containerDocuments } from "@shared/schema";
import {
  ProtectedAssetAccessError,
  authorizeProtectedAssetAccess,
  type ProtectedAssetLookup,
  type ProtectedAssetRecord,
} from "./protectedAssetAccessPolicy";
import { AuthorizationDeniedError, type AuthorizationActor } from "./authorizationPolicy";
import { defined } from "@shared/defined";

interface ContainerDocumentAsset extends ProtectedAssetRecord {
  fileData: string | null;
}

function actorFromRequest(req: Request): AuthorizationActor | null {
  const session = req.session;
  const companyId = session.currentCompanyId;
  if (!session.userId || !session.currentRole || !companyId) return null;
  if (session.factoryCompanyId != null && session.factoryCompanyId !== companyId) return null;
  return {
    userId: session.userId,
    role: session.currentRole,
    companyId,
    permissions: Array.isArray(session.securityPermissions)
      ? session.securityPermissions.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function attachmentContentDisposition(fileName: string): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\;]/g, "_");
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export async function authorizeContainerDocumentDownload(
  lookup: ProtectedAssetLookup,
  actor: AuthorizationActor | null,
  storageKey: string
) {
  return authorizeProtectedAssetAccess(lookup, {
    actor,
    assetId: storageKey,
    kind: "attachment",
    action: "download",
    domain: "factory",
    requiredPermission: "factory.documents.download",
    // Preserve current behavior for authenticated factory roles while the shared
    // policy supplies the canonical same-company and asset-integrity boundary.
    allowedRoles: actor?.role ? [actor.role] : [],
  });
}

/** Access refusals answer 404 (or 403 when forbidden); any other error goes to the next handler. */
function sendDownloadRefusal(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof AuthorizationDeniedError) {
    return res.status(404).json({ message: "Not found" });
  }
  if (error instanceof ProtectedAssetAccessError) {
    const forbidden = error.message === "Forbidden";
    return res.status(forbidden ? 403 : 404).json({ message: forbidden ? "Forbidden" : "Not found" });
  }
  return next(error);
}

/** The refusal is JSON: without clearing them it would go out under the document's own type and name. */
function refuseMissingFile(res: Response) {
  res.removeHeader("Content-Type");
  res.removeHeader("Content-Disposition");
  return res.status(404).json({ message: "Not found" });
}

/**
 * Serves container documents through the Program 3 protected-asset boundary.
 * Other legacy upload folders are delegated to the existing route.
 */
export function createContainerDocumentDownloadHandler(db: Pick<Database, "select">) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const folder = String(req.params.folder ?? "");
    if (folder !== "container-docs") return next();

    const filename = String(req.params.filename ?? "");
    const storageKey = `${folder}/${filename}`;
    const lookup: ProtectedAssetLookup = {
      async loadAsset(assetId, kind) {
        if (kind !== "attachment" || String(assetId) !== storageKey) return null;
        const [doc] = await db
          .select({
            id: containerDocuments.id,
            companyId: containerDocuments.companyId,
            uploadedBy: containerDocuments.uploadedBy,
            storageKey: containerDocuments.storageKey,
            fileName: containerDocuments.fileName,
            mimeType: containerDocuments.mimeType,
            fileData: containerDocuments.fileData,
          })
          .from(containerDocuments)
          .where(eq(containerDocuments.storageKey, storageKey))
          .limit(1);
        if (!doc) return null;
        const byteSize = doc.fileData ? Buffer.from(doc.fileData, "base64").byteLength : null;
        return {
          id: doc.id,
          kind: "attachment",
          companyId: doc.companyId,
          ownerUserId: doc.uploadedBy,
          storageKey: doc.storageKey,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          byteSize,
          deletedAt: null,
          fileData: doc.fileData,
        } as ContainerDocumentAsset;
      },
    };

    try {
      const decision = await authorizeContainerDocumentDownload(lookup, actorFromRequest(req), storageKey);
      const asset = decision.asset as ContainerDocumentAsset;
      const safeFileName = decision.safeFileName ?? "download";
      const mimeType = asset.mimeType || "application/octet-stream";
      const uploadsDir = path.resolve(process.cwd(), "uploads");
      // This is the traversal guard: a stored key must resolve inside uploads/.
      // nosemgrep: javascript.express.security.audit.express-path-join-resolve-traversal.express-path-join-resolve-traversal, javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
      const diskPath = path.resolve(path.join(uploadsDir, defined(asset.storageKey, "container document storage key")));
      if (!diskPath.startsWith(uploadsDir + path.sep)) return res.status(404).json({ message: "Not found" });

      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", attachmentContentDisposition(safeFileName));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");

      if (fs.existsSync(diskPath)) return res.sendFile(diskPath);
      if (!asset.fileData) return refuseMissingFile(res);
      return res.send(Buffer.from(asset.fileData, "base64"));
    } catch (error) {
      return sendDownloadRefusal(error, res, next);
    }
  };
}
