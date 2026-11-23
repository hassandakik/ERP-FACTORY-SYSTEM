// Extracted from ./documents.ts
import { db } from "../../../db";
import { factoryShippingContainerRows, factoryShippingContainerDocuments } from "@shared/schema";
import { eq, and } from "drizzle-orm";

/** The row, if it belongs to the company. */
export function selectOwnedShippingContainerRow(companyId: number, id: number) {
  return db
    .select({ id: factoryShippingContainerRows.id })
    .from(factoryShippingContainerRows)
    .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
}

export function insertShippingContainerDocument(values: typeof factoryShippingContainerDocuments.$inferInsert) {
  return db.insert(factoryShippingContainerDocuments).values(values).returning({
    id: factoryShippingContainerDocuments.id,
    scrId: factoryShippingContainerDocuments.scrId,
    displayName: factoryShippingContainerDocuments.displayName,
    fileName: factoryShippingContainerDocuments.fileName,
    originalName: factoryShippingContainerDocuments.originalName,
    fileUrl: factoryShippingContainerDocuments.fileUrl,
    fileType: factoryShippingContainerDocuments.fileType,
    fileSize: factoryShippingContainerDocuments.fileSize,
    uploadedBy: factoryShippingContainerDocuments.uploadedBy,
    uploadedAt: factoryShippingContainerDocuments.uploadedAt,
  });
}

/** Verify ownership through both tables in one query. */
export function selectOwnedShippingContainerDocument(companyId: number, id: number, docId: number) {
  return db
    .select({
      id: factoryShippingContainerDocuments.id,
      fileName: factoryShippingContainerDocuments.fileName,
    })
    .from(factoryShippingContainerDocuments)
    .innerJoin(
      factoryShippingContainerRows,
      eq(factoryShippingContainerDocuments.scrId, factoryShippingContainerRows.id)
    )
    .where(
      and(
        eq(factoryShippingContainerDocuments.id, docId),
        eq(factoryShippingContainerDocuments.scrId, id),
        eq(factoryShippingContainerRows.companyId, companyId)
      )
    );
}

export function selectShippingContainerDocumentFile(filename: string) {
  return db
    .select({
      fileData: factoryShippingContainerDocuments.fileData,
      fileType: factoryShippingContainerDocuments.fileType,
      originalName: factoryShippingContainerDocuments.originalName,
      companyId: factoryShippingContainerDocuments.companyId,
    })
    .from(factoryShippingContainerDocuments)
    .where(eq(factoryShippingContainerDocuments.fileName, filename));
}

export function selectOwnedShippingInvoiceFileName(companyId: number, id: number) {
  return db
    .select({
      id: factoryShippingContainerRows.id,
      fileName: factoryShippingContainerRows.shippingInvoiceFileName,
    })
    .from(factoryShippingContainerRows)
    .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
}

export function clearShippingInvoiceFile(id: number) {
  return db
    .update(factoryShippingContainerRows)
    .set({
      shippingInvoiceFileName: null,
      shippingInvoiceOriginalName: null,
      shippingInvoiceFileUrl: null,
      shippingInvoiceFileData: null,
      shippingInvoiceFileType: null,
      updatedAt: new Date(),
    })
    .where(eq(factoryShippingContainerRows.id, id));
}

export function selectShippingInvoiceFile(filename: string) {
  return db
    .select({
      shippingInvoiceFileData: factoryShippingContainerRows.shippingInvoiceFileData,
      shippingInvoiceFileType: factoryShippingContainerRows.shippingInvoiceFileType,
      shippingInvoiceOriginalName: factoryShippingContainerRows.shippingInvoiceOriginalName,
      companyId: factoryShippingContainerRows.companyId,
    })
    .from(factoryShippingContainerRows)
    .where(eq(factoryShippingContainerRows.shippingInvoiceFileName, filename));
}
