/** Database reads and writes for the documents attached to a rental unit. */
import { and, desc, eq } from "drizzle-orm";
import { propertyUnitDocuments, propertyUnits } from "@shared/schema";
import { db } from "../../db";
import { writeAuditEvent } from "../audit";
import type { RentalModule } from "./rentalPaymentDeletionServiceHelpers";

export type RentalDocumentActor = { userId: string; username: string; companyId: number };
export type RentalDocumentFile = Pick<
  typeof propertyUnitDocuments.$inferInsert,
  "originalName" | "fileType" | "sizeBytes" | "fileData"
>;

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

function documentScope(companyId: number, module: RentalModule, unitId: number, docId?: number) {
  return and(
    eq(docs.companyId, companyId),
    eq(docs.module, module),
    eq(docs.unitId, unitId),
    docId === undefined ? undefined : eq(docs.id, docId)
  );
}

export async function ownedUnit(companyId: number, module: RentalModule, id: number) {
  const [unit] = await db
    .select({ id: propertyUnits.id })
    .from(propertyUnits)
    .where(and(eq(propertyUnits.id, id), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module)));
  return unit;
}

export async function listRentalUnitDocuments(companyId: number, module: RentalModule, id: number) {
  return db
    .select(metadata)
    .from(docs)
    .where(documentScope(companyId, module, id))
    .orderBy(desc(docs.createdAt), desc(docs.id));
}

export async function readRentalUnitDocumentFile(companyId: number, module: RentalModule, id: number, docId: number) {
  const [row] = await db
    .select({
      originalName: docs.originalName,
      fileType: docs.fileType,
      fileData: docs.fileData,
      sizeBytes: docs.sizeBytes,
    })
    .from(docs)
    .where(documentScope(companyId, module, id, docId));
  return row;
}

export async function createRentalUnitDocument(
  actor: RentalDocumentActor,
  module: RentalModule,
  id: number,
  file: RentalDocumentFile,
  displayName: string
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(docs)
      .values({
        ...file,
        displayName,
        companyId: actor.companyId,
        module,
        unitId: id,
      })
      .returning(metadata);
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId: actor.companyId,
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
}

// Replacing metadata and bytes in one UPDATE preserves the old file on failure.
export async function replaceRentalUnitDocument(
  actor: RentalDocumentActor,
  module: RentalModule,
  { id, docId }: { id: number; docId: number },
  file: RentalDocumentFile,
  displayName?: string
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(docs)
      .set({
        ...file,
        ...(displayName ? { displayName } : {}),
        updatedAt: new Date(),
      })
      .where(documentScope(actor.companyId, module, id, docId))
      .returning(metadata);
    if (!row) return null;
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId: actor.companyId,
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
}

export async function deleteRentalUnitDocument(
  actor: RentalDocumentActor,
  module: RentalModule,
  id: number,
  docId: number
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(docs)
      .where(documentScope(actor.companyId, module, id, docId))
      .returning(metadata);
    if (!row) return null;
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId: actor.companyId,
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
}
