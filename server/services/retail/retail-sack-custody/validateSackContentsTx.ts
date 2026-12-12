/** Read-only catalog and media validation shared by sack contents and submission. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { loadRetailSupplierCatalogSnapshot, planRetailSupplierCatalog } from "../retailSupplierCatalogPreview";
import {
  RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES,
  retailSupplierFileMagicMatches,
} from "./retailSupplierImportFileValidation";
import type { z } from "zod";
import type { pendingSackLineSchema } from "./retailPendingSackService";

export type SackContentLine = z.infer<typeof pendingSackLineSchema>;
export async function validateSackContentMediaTx(
  tx: DbTransaction,
  companyId: number,
  lines: ReadonlyArray<SackContentLine>
) {
  const ids = [...new Set(lines.flatMap((line) => line.imageUrls.map((url) => Number(url.split("/").pop()))))];
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error("Invalid sack photo reference");
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    const files = await tx
      .select({
        id: storedFiles.id,
        fileType: storedFiles.fileType,
        fileSize: storedFiles.fileSize,
        signature: sql<string>`left(${storedFiles.fileData},48)`,
      })
      .from(storedFiles)
      .where(and(eq(storedFiles.companyId, companyId), inArray(storedFiles.id, chunk)));
    const byId = new Map(files.map((file) => [file.id, file]));
    for (const id of chunk) {
      const file = byId.get(id);
      if (
        !file ||
        !RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES.has(file.fileType) ||
        file.fileSize < 1 ||
        file.fileSize > 10 * 1024 * 1024 ||
        !retailSupplierFileMagicMatches(file.fileType, file.signature)
      )
        throw new Error("Sack photo is missing, unsafe or outside this company");
    }
  }
}
export async function validateSackCatalogTx(
  tx: DbTransaction,
  companyId: number,
  lines: ReadonlyArray<SackContentLine>
) {
  if (!lines.length) return;
  const snapshot = await loadRetailSupplierCatalogSnapshot(tx, companyId);
  const plan = planRetailSupplierCatalog(
    lines.map((line) => ({
      rowNumber: line.rowNumber,
      name: line.name,
      category: line.category,
      brand: line.brand,
      color: line.color,
      size: line.size,
      sku: line.sku,
      barcode: line.barcode,
    })),
    snapshot
  );
  const first = plan.decisions.find((d) => d.status === "conflict");
  if (first)
    throw new Error(
      `Sack row ${first.rowNumber}: ${first.messages.join("; ")}. Edit the existing item quantity if it is the same variant.`
    );
}
