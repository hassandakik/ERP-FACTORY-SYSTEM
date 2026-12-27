import { db } from "../../../db";
import { containerDocuments, containerDocumentTypes, containers } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function refreshDocumentStatusAfterDelete(containerId: number) {
  const allDocs = await db.select().from(containerDocuments).where(eq(containerDocuments.containerId, containerId));
  const allDocTypes = await db.select().from(containerDocumentTypes);
  const requiredTypes = allDocTypes.filter((dt) => dt.isRequired);
  const uploadedTypeIds = new Set(allDocs.map((d) => d.docTypeId));
  const allComplete = requiredTypes.length > 0 && requiredTypes.every((rt) => uploadedTypeIds.has(rt.id));
  await db.update(containers).set({ docReceived: allComplete }).where(eq(containers.id, containerId));
  return { success: true };
}
