// Extracted from ./confirmSackIntake.ts
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { accountingPostingRequests, companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { type DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { type RetailJournalActor } from "../retail-sack-custody/retailLedgerPosting";
import { lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";

export const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const metaSchema = z
  .object({
    status: z.enum(["draft", "awaiting_receipt"]),
    accountingStatus: z.enum(["not_posted", "posted"]),
    voucherId: id.nullable(),
    version: z.number().int().nonnegative(),
    sourceType: z.enum(["external", "factory"]),
    supplierId: id,
    locationId: id,
    sackReference: z.string().trim().min(1).max(191),
    invoiceReference: z.string().max(100),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    currency: z.string().length(3),
    exchangeRate: z.string(),
    totalCost: z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
    invoiceBatchId: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    reservationId: id.optional(),
    factoryCompanyId: id.optional(),
  })
  .passthrough();

export type IntakeMetadata = z.infer<typeof metaSchema>;
type IntakeRow = typeof retailStockOperations.$inferSelect;
type Confirmation = {
  tx: DbTransaction;
  companyId: number;
  operationId: number;
  actor: RetailJournalActor;
  expectedVersion: number;
  book: boolean;
  adopt: number | null;
  mode: string;
};
export type SackIntakeForConfirmation = Confirmation & { row: IntakeRow; meta: IntakeMetadata };
export async function lockIntake({ tx, companyId, operationId }: Confirmation) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [row] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, operationId),
        inArray(retailStockOperations.operationType, ["sack_intake_draft", "pending_sack"])
      )
    )
    .limit(1)
    .for("update");
  if (!row) throw new Error("Sack intake not found");
  return row;
}

export function isConfirmationReplay(row: IntakeRow, { expectedVersion, mode, adopt, book }: Confirmation) {
  const confirmReplay =
    row.operationType === "pending_sack" &&
    row.metadata.confirmedVersion === expectedVersion &&
    (row.metadata.confirmationMode ?? "confirm") === mode &&
    (!adopt || row.metadata.voucherId === adopt);
  const bookReplay =
    book && row.metadata.status === "awaiting_receipt" && row.metadata.bookedVersion === expectedVersion;
  return confirmReplay || bookReplay;
}

export async function replayConfirmation({ tx, companyId, operationId }: Confirmation, row: IntakeRow) {
  // A retry must still pass current cross-company authorization.
  if (row.metadata.sourceType === "factory") {
    const { requireAuthorizedSackPairTx } = await import("../retail-sack-custody/factoryRetailSackPair");
    await requireAuthorizedSackPairTx(tx, {
      retailCompanyId: companyId,
      factoryCompanyId: id.parse(row.metadata.factoryCompanyId),
    });
  }
  return { ...row.metadata, operationId, replayed: true };
}

export function readDraftMetadata(row: IntakeRow, { expectedVersion, book, adopt }: Confirmation) {
  if (row.operationType !== "sack_intake_draft") throw new Error("Sack already confirmed; reload the current receipt");
  const meta = metaSchema.parse(row.metadata);
  if (meta.version !== expectedVersion) throw new Error("Sack intake changed; reload before confirming");
  if ((book || adopt) && meta.sourceType !== "factory")
    throw Error("Only a source-bound Factory invoice can be booked or adopted");
  assertDraftPostingState(meta, adopt);
  return meta;
}

function assertDraftPostingState(meta: IntakeMetadata, adopt: number | null) {
  if (meta.status === "awaiting_receipt" && (!adopt || meta.accountingStatus !== "posted" || meta.voucherId !== adopt))
    throw Error("This invoice is already booked; adopt its original payable when receiving the sack");
  if (meta.status === "draft" && (meta.accountingStatus !== "not_posted" || meta.voucherId !== null))
    throw Error("Draft posting metadata is inconsistent");
}

export async function verifyOriginalPayable({ tx, companyId, operationId, adopt }: Confirmation) {
  const [originalMarker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, `retail-pending-sack:${companyId}:${operationId}`)
      )
    )
    .limit(1)
    .for("update");
  if (originalMarker && !adopt)
    throw Error("Existing source posting found; review the original voucher before adopting it");
  if (
    adopt &&
    (!originalMarker ||
      originalMarker.voucherId !== adopt ||
      originalMarker.sourceType !== "retail-pending-sack" ||
      originalMarker.sourceId !== String(operationId))
  )
    throw Error("Selected payable is not the original engine posting for this Factory intake");
}

export async function lockReceiptParties({ tx, companyId, meta }: SackIntakeForConfirmation) {
  const [company] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (!company || company.companyType !== "retail" || company.baseCurrency !== "USD")
    throw new Error("Active USD Retail company required");
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id, openingBalance: companyScopedSuppliers.openingBalance })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, meta.supplierId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .limit(1)
    .for("update");
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, meta.locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!supplier || !location) throw new Error("Supplier and receiving location must be active");
  return supplier;
}
