import { db } from "../../db";
import { supplierProformaLines } from "@shared/schema";
import type { NormalizedProformaImportLine } from "../../routes/helpers/proformaImportValidation";

export const MAX_IMPORT_LINES = 10_000;
const BULK_CHUNK_SIZE = 50;
export const MAX_REPORTED_ERRORS = 5;

export type InsertableLine = NormalizedProformaImportLine & { proformaId: number };

export async function insertAtomically(lines: InsertableLine[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (let i = 0; i < lines.length; i += BULK_CHUNK_SIZE) {
      await tx.insert(supplierProformaLines).values(lines.slice(i, i + BULK_CHUNK_SIZE));
    }
  });
}

export async function insertAtomicallyOneByOne(lines: InsertableLine[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const line of lines) {
      await tx.insert(supplierProformaLines).values(line);
    }
  });
}
