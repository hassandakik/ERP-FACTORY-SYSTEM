// Extracted from ./retailSupplierPurchaseService.ts
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { locations, retailStockOperations, storedFiles } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { ensureFirstRetailSupplierOpeningTx } from "../retail-sack-custody/ensureFirstRetailSupplierOpeningTx";
import type { RetailSupplierPurchaseItem } from "../retailSupplierPurchaseHistory";
import {
  retailSupplierFileMagicMatches,
  RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES,
  RETAIL_SUPPLIER_ALLOWED_INVOICE_TYPES,
} from "../retail-sack-custody/retailSupplierImportFileValidation";
import type { DbTransaction } from "../../../db";
import { assertSackReferenceUnclaimedTx, lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";
import type { parseRetailSupplierPurchase } from "./parseRetailSupplierPurchase";

export function responseOf(meta: Record<string, unknown>) {
  return {
    operationId: Number(meta.operationId),
    voucherId: Number(meta.voucherId),
    supplierId: Number(meta.supplierId),
    locationId: Number(meta.locationId),
    invoiceReference: String(meta.invoiceReference),
    sackCode: typeof meta.sackCode === "string" ? meta.sackCode : null,
    sackReference: typeof meta.sackReference === "string" ? meta.sackReference : null,
    currency: String(meta.currency),
    purchaseTotal: String(meta.purchaseTotal),
    baseTotal: String(meta.baseTotal),
    items: meta.items as RetailSupplierPurchaseItem[],
    deliveryReference: typeof meta.deliveryReference === "string" ? meta.deliveryReference : "",
    partialReceipt: meta.partialReceipt === true,
    invoiceFileId: meta.invoiceFileId ? Number(meta.invoiceFileId) : null,
  };
}

type PurchaseData = Pick<ReturnType<typeof parseRetailSupplierPurchase>, "input" | "fingerprint" | "currency">;
type PurchaseScope = PurchaseData & {
  tx: DbTransaction;
  companyId: number;
  actor: { userId: string; username?: string | null };
};
async function readPurchaseReplay({ tx, companyId, input, fingerprint }: PurchaseScope) {
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [previous] = await tx
    .select({ metadata: retailStockOperations.metadata })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);
  if (previous) {
    if (previous.metadata?.fingerprint !== fingerprint || previous.metadata?.operationType !== "supplier_purchase") {
      throw new Error("Request ID was already used for a different stock operation");
    }
    return { done: true as const, value: { replayed: true, ...responseOf(previous.metadata) } };
  }
}

async function checkReceiptReferences({ tx, companyId, input }: PurchaseScope) {
  // A Factory invoice booked before arrival already credits the supplier.
  // Its operation stays a draft until the physical sack is received.
  const [pending] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        or(
          eq(retailStockOperations.operationType, "pending_sack"),
          and(
            eq(retailStockOperations.operationType, "sack_intake_draft"),
            sql`(${retailStockOperations.metadata}->>'status' = 'awaiting_receipt' OR (${retailStockOperations.metadata}->>'status' = 'draft' AND ${retailStockOperations.metadata}->>'invoiceBatchId' IS NOT NULL))`
          )
        ),
        sql`((${input.sackReference || ""} <> '' AND
        lower(trim(${retailStockOperations.metadata}->>'sackReference')) = ${(input.sackReference || "").toLowerCase()})
        OR (${retailStockOperations.metadata}->>'supplierId' = ${String(input.supplierId)}
        AND (lower(trim(${retailStockOperations.referenceId})) = lower(${input.invoiceReference})
          OR (${retailStockOperations.operationType} = 'sack_intake_draft' AND lower(trim(${retailStockOperations.metadata}->>'invoiceReference')) = lower(${input.invoiceReference})))))`
      )
    )
    .limit(1);
  if (pending) throw new Error("Sack or invoice already received through pending sack management");

  if (input.sackReference) {
    await assertSackReferenceUnclaimedTx(tx, companyId, input.sackReference, "ordinary-receipt");
    const [existingSack] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "supplier_purchase"),
          sql`lower(trim(${retailStockOperations.metadata}->>'sackReference')) = ${input.sackReference.toLowerCase()}`
        )
      )
      .limit(1);
    if (existingSack) throw new Error("Sack reference already received; open the existing sack to reprint labels");
  }
}

async function verifyPurchaseParties({ tx, companyId, input }: PurchaseScope) {
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.id, input.supplierId),
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.active, true),
        sql`${companyScopedSuppliers.deletedAt} IS NULL`
      )
    )
    .limit(1);
  if (!supplier) throw new Error("Supplier is inactive or does not belong to this company");
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.id, input.locationId), eq(locations.active, true)))
    .limit(1);
  if (!location) throw new Error("Receiving location is not active in this company");
}

async function verifyPurchaseInvoice({ tx, companyId, input, actor, currency }: PurchaseScope) {
  const today = await companyBusinessDate(companyId, tx);
  if (input.invoiceDate > today) throw new Error("Supplier invoice date cannot be in the future");
  const openingDate = await ensureFirstRetailSupplierOpeningTx(tx, companyId, input.invoiceDate, today, actor);
  if (input.invoiceDate < openingDate) {
    throw new Error("Supplier invoice date cannot be earlier than the Retail inventory opening date");
  }
  const invoiceReceipts = await tx
    .select({
      id: retailStockOperations.id,
      metadata: retailStockOperations.metadata,
    })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "supplier_purchase"),
        sql`${retailStockOperations.metadata}->>'supplierId' = ${String(input.supplierId)}`,
        sql`lower(trim(${retailStockOperations.referenceId})) = lower(trim(${input.invoiceReference}))`
      )
    );
  for (const prior of invoiceReceipts) verifyPartialReceipt(prior.metadata ?? {}, input, currency);
}
function verifyPartialReceipt(old: Record<string, unknown>, input: PurchaseScope["input"], currency: string) {
  if (!input.partialReceipt || old.partialReceipt !== true) {
    throw new Error(
      "Supplier invoice already received; use a partial delivery reference only if prior receipts were partial"
    );
  }
  if (
    String(old.deliveryReference ?? "")
      .trim()
      .toLowerCase() === input.deliveryReference.trim().toLowerCase()
  ) {
    throw new Error("This supplier invoice delivery reference has already been received");
  }
  if (String(old.currency ?? "").toUpperCase() !== currency) {
    throw new Error("All partial deliveries of the same supplier invoice must use the same currency");
  }
}

async function checkSupplierPictures({ tx, companyId, input }: PurchaseScope) {
  const fileIds = [
    ...new Set(input.lines.flatMap((line) => line.imageUrls.map((url) => Number(url.split("/").pop())))),
  ];
  const pictureErrorMessage = "Supplier picture is missing, unsafe, or does not belong to this company";
  if (fileIds.some((fileId) => !Number.isSafeInteger(fileId) || fileId < 1)) {
    throw new Error(pictureErrorMessage);
  }
  const pictureFiles =
    fileIds.length === 0
      ? []
      : await tx
          .select({
            id: storedFiles.id,
            fileType: storedFiles.fileType,
            fileSize: storedFiles.fileSize,
            signature: sql<string>`left(${storedFiles.fileData}, 48)`,
          })
          .from(storedFiles)
          .where(and(eq(storedFiles.companyId, companyId), inArray(storedFiles.id, fileIds)))
          .limit(fileIds.length);
  const pictureFilesById = new Map(pictureFiles.map((file) => [file.id, file]));
  for (const fileId of fileIds) {
    const file = pictureFilesById.get(fileId);
    if (
      !file ||
      !RETAIL_SUPPLIER_ALLOWED_IMAGE_TYPES.has(file.fileType) ||
      file.fileSize < 1 ||
      file.fileSize > 10 * 1024 * 1024 ||
      !retailSupplierFileMagicMatches(file.fileType, file.signature)
    ) {
      throw new Error(pictureErrorMessage);
    }
  }
}

async function checkInvoiceAttachment({ tx, companyId, input }: PurchaseScope) {
  if (input.invoiceFileId) {
    const [attachment] = await tx
      .select({
        id: storedFiles.id,
        fileType: storedFiles.fileType,
        fileSize: storedFiles.fileSize,
        signature: sql<string>`left(${storedFiles.fileData}, 48)`,
      })
      .from(storedFiles)
      .where(and(eq(storedFiles.companyId, companyId), eq(storedFiles.id, input.invoiceFileId)))
      .limit(1);
    if (
      !attachment ||
      !RETAIL_SUPPLIER_ALLOWED_INVOICE_TYPES.has(attachment.fileType) ||
      attachment.fileSize < 1 ||
      attachment.fileSize > 10 * 1024 * 1024 ||
      !retailSupplierFileMagicMatches(attachment.fileType, attachment.signature)
    ) {
      throw new Error("Invoice attachment must be a company-owned PDF, JPG or PNG with valid content, up to 10 MB");
    }
  }
}

export async function beginRetailSupplierPurchaseOperation(
  {
    input,
    fingerprint,
    currency,
  }: Pick<ReturnType<typeof parseRetailSupplierPurchase>, "input" | "fingerprint" | "currency">,
  tx: DbTransaction,
  companyId: number,
  actor: { userId: string; username?: string | null }
) {
  const purchase = { tx, companyId, input, actor, currency, fingerprint };
  const replay = await readPurchaseReplay(purchase);
  if (replay) return replay;
  await checkReceiptReferences(purchase);
  await verifyPurchaseParties(purchase);
  await verifyPurchaseInvoice(purchase);
  await checkSupplierPictures(purchase);
  await checkInvoiceAttachment(purchase);
  const [operation] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "supplier_purchase",
      idempotencyKey: input.idempotencyKey,
      referenceId: input.invoiceReference,
      createdBy: actor.userId,
      metadata: { operationType: "supplier_purchase", fingerprint, supplierId: input.supplierId },
    })
    .returning({ id: retailStockOperations.id });
  return { done: false as const, operation };
}
