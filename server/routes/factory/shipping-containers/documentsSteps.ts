// Extracted from ./documents.ts
import type { Request, Response } from "express";
import { insertShippingContainerDocument } from "../../../services/factory/shipping-containers/documentsQueries";

/** The last part of a document upload: record the document and answer with it. */
export async function respondWithSavedShippingContainerDocument(
  req: Request,
  res: Response,
  saved: {
    companyId: number;
    id: number;
    displayName: string;
    generatedFilename: string;
    fileUrl: string;
    fileData: string;
    file: NonNullable<Request["file"]>;
  }
) {
  const { companyId, id, displayName, generatedFilename, fileUrl, fileData, file } = saved;
  const username: string | null = req.session.username || req.session.email || req.session.name || null;

  const [doc] = await insertShippingContainerDocument({
    companyId,
    scrId: id,
    displayName,
    fileName: generatedFilename,
    originalName: file.originalname,
    fileUrl,
    fileType: file.mimetype,
    fileSize: file.size,
    fileData,
    uploadedBy: username,
  });

  if (!doc || !doc.id || !doc.fileName || !doc.fileUrl) {
    return res.status(500).json({ message: "Upload failed: database did not return a valid document record" });
  }

  return res.json({ ...doc, isGhost: false });
}
