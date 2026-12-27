import { db } from "../../db";
import { containerDocuments, containerDocumentTypes } from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface LoadReadableContainerDocumentsInput {
  containerId: number;
  companyId: number;
}

export async function loadReadableContainerDocuments({ containerId, companyId }: LoadReadableContainerDocumentsInput) {
  const rawDocs = await db
    .select()
    .from(containerDocuments)
    .where(and(eq(containerDocuments.containerId, containerId), eq(containerDocuments.companyId, companyId)));
  const docTypes = await db.select().from(containerDocumentTypes).orderBy(containerDocumentTypes.label);
  const requiredTypes = docTypes.filter(
    (docType) => docType.isRequired && (docType.companyId == null || docType.companyId === companyId)
  );
  const uploadedTypeIds = new Set(rawDocs.map((doc) => doc.docTypeId));

  const documents = rawDocs.map((doc) => ({
    ...doc,
    fileData: undefined,
    isGhost: !doc.storageKey && !doc.fileData,
  }));
  return {
    documents,
    docTypes: docTypes.filter((docType) => docType.companyId == null || docType.companyId === companyId),
    completeness: {
      total: requiredTypes.length,
      uploaded: requiredTypes.filter((docType) => uploadedTypeIds.has(docType.id)).length,
      complete: requiredTypes.every((docType) => uploadedTypeIds.has(docType.id)),
    },
  };
}
