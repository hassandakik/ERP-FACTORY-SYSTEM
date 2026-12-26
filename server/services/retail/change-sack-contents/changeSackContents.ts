import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { pendingSackLineSchema } from "../retail-sack-custody/retailPendingSackService";
import { allocateRetailSackCost } from "../retail-sack-custody/retailSackCostAllocation.mjs";
import { applySackContentChange } from "./retailSackContentChanges.mjs";
import {
  validateSackCatalogTx,
  validateSackContentMediaTx,
  type SackContentLine,
} from "../retail-sack-custody/validateSackContentsTx";
import { lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";

const newLine = pendingSackLineSchema
  .omit({ rowNumber: true })
  .strict()
  .extend({
    barcode: z
      .string()
      .trim()
      .max(191)
      .refine((v) => !v || /^[a-zA-Z0-9-]{4,191}$/.test(v), "Invalid barcode")
      .default(""),
  });
const rowNumber = z.number().int().min(2).max(Number.MAX_SAFE_INTEGER);
const common = { expectedVersion: z.number().int().nonnegative(), requestId: z.string().trim().min(12).max(100) };
export const sackContentChangeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("append"),
    source: z.enum(["manual", "excel"]),
    fileDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    lines: z.array(newLine).min(1).max(5000),
  }),
  z.strictObject({ ...common, kind: z.literal("edit"), rowNumber, line: newLine }),
  z.strictObject({ ...common, kind: z.literal("remove"), rowNumber }),
]);
const metadataSchema = z
  .object({
    status: z.enum(["draft", "pending"]),
    version: z.number().int().nonnegative(),
    locationId: z.number().int().positive(),
    contents: z.array(pendingSackLineSchema).max(50000),
    nextContentRow: rowNumber.optional(),
    baseTotal: z.string().optional(),
    totalCost: z.string(),
    currency: z.string(),
    exchangeRate: z.string(),
  })
  .passthrough();
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function sackContentsPreview(meta: z.infer<typeof metadataSchema>, rows: SackContentLine[]) {
  const base =
    meta.status === "pending"
      ? meta.baseTotal
      : new MoneyDecimal(meta.totalCost).div(meta.currency === "USD" ? "1" : meta.exchangeRate).toFixed(6);
  if (typeof base !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(base))
    throw new Error("Sack base cost cannot be allocated");
  const allocation = rows.length ? allocateRetailSackCost(base, rows) : null;
  return {
    itemRows: rows.length,
    quantity: allocation?.quantity ?? 0,
    baseTotal: base,
    averageCost: allocation ? new MoneyDecimal(base).div(allocation.quantity).toFixed(6) : null,
  };
}

/** Every edit is versioned and has an independent durable request identity.
 * Neither the draft nor pending state creates sellable stock or changes the
 * original payable. Draft contents survive later financial confirmation. */
type ContentsChange = {
  tx: DbTransaction;
  companyId: number;
  operationId: number;
  input: z.infer<typeof sackContentChangeSchema>;
  userId: string;
  eventKey: string;
  fingerprint: string;
};
type ContentsOperation = typeof retailStockOperations.$inferSelect;
async function lockContentsOperation({ tx, companyId, operationId }: ContentsChange) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [company] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.companyType, "retail"), eq(companies.active, true)))
    .limit(1);
  if (!company) throw new Error("Active Retail company required");
  const [record] = await tx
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
  if (!record) throw new Error("Sack not found");
  return record;
}

async function readContentsReplay({ tx, companyId, eventKey, operationId, fingerprint }: ContentsChange) {
  const [event] = await tx
    .select()
    .from(retailStockOperations)
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, eventKey)))
    .limit(1);
  if (event) {
    if (
      event.operationType !== "sack_contents_edit" ||
      event.referenceId !== String(operationId) ||
      event.metadata.fingerprint !== fingerprint
    )
      throw new Error("Request already used for a different sack contents change");
    return { operationId, replayed: true, version: event.metadata.version };
  }
}

async function readEditableContents({ tx, companyId, input }: ContentsChange, record: ContentsOperation) {
  const meta = metadataSchema.parse(record.metadata);
  if ((meta.status === "draft") !== (record.operationType === "sack_intake_draft"))
    throw new Error("Sack status does not match receipt");
  if (meta.version !== input.expectedVersion) throw new Error("Sack contents changed; reload before editing");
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
  if (!location) throw new Error("Receiving location is no longer active");
  return meta;
}

async function verifySpreadsheet({ tx, companyId, input, operationId }: ContentsChange) {
  const rowsDigest = input.kind === "append" && input.source === "excel" ? digest(input.lines) : null;
  if (rowsDigest && input.kind === "append") {
    const [duplicate] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "sack_contents_edit"),
          eq(retailStockOperations.referenceId, String(operationId)),
          sql`(${retailStockOperations.metadata}->>'fileDigest'=${input.fileDigest} OR
          ${retailStockOperations.metadata}->>'rowsDigest'=${rowsDigest})`
        )
      )
      .limit(1);
    if (duplicate) throw new Error("This spreadsheet was already imported into this sack");
  }
  return rowsDigest;
}

async function saveContentsEdit(
  change: ContentsChange,
  record: ContentsOperation,
  meta: z.infer<typeof metadataSchema>,
  rowsDigest: string | null
) {
  const { tx, companyId, userId, operationId, input, eventKey, fingerprint } = change;
  const nextRow = meta.nextContentRow ?? meta.contents.reduce((n, line) => Math.max(n, line.rowNumber + 1), 2);
  const plan = applySackContentChange<Omit<SackContentLine, "rowNumber">>(meta.contents, nextRow, input);
  const rows = z.array(pendingSackLineSchema).max(50000).parse(plan.rows);
  await validateSackContentMediaTx(tx, companyId, rows);
  await validateSackCatalogTx(tx, companyId, rows);
  const preview = sackContentsPreview(meta, rows);
  const version = meta.version + 1;
  await tx
    .update(retailStockOperations)
    .set({
      metadata: {
        ...record.metadata,
        contents: rows,
        nextContentRow: plan.nextRow,
        version,
        contentsPreview: preview,
        contentsUpdatedBy: userId,
        contentsUpdatedAt: new Date().toISOString(),
      },
    })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  await tx.insert(retailStockOperations).values({
    companyId,
    operationType: "sack_contents_edit",
    idempotencyKey: eventKey,
    referenceId: String(operationId),
    createdBy: userId,
    metadata: {
      fingerprint,
      version,
      kind: input.kind,
      fileDigest: input.kind === "append" ? (input.fileDigest ?? null) : null,
      rowsDigest,
      itemRows: preview.itemRows,
      quantity: preview.quantity,
    },
  });
  return { operationId, replayed: false, version, preview };
}

export async function changeSackContents(companyId: number, operationId: number, userId: string, raw: unknown) {
  const input = sackContentChangeSchema.parse(raw);
  if (input.kind === "append" && input.source === "excel" && !input.fileDigest)
    throw new Error("Spreadsheet digest required");
  if (input.kind === "append" && input.source === "manual" && (input.fileDigest || input.lines.length !== 1))
    throw new Error("Manual entry requires one line");
  const fingerprint = digest(input);
  const eventKey = `sack-content:${operationId}:${input.requestId}`;
  return db.transaction(async (tx) => {
    const change = { tx, companyId, operationId, userId, input, eventKey, fingerprint };
    const record = await lockContentsOperation(change);
    const previous = await readContentsReplay(change);
    if (previous) return previous;
    const meta = await readEditableContents(change, record);
    const rowsDigest = await verifySpreadsheet(change);
    return saveContentsEdit(change, record, meta, rowsDigest);
  });
}
