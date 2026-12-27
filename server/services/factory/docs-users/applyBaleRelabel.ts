import { anyBaleReferenceMaxSql } from "../../../lib/factoryBaleReferenceMax";
import type { DbTransaction } from "../../../db";
import {
  factoryBales,
  factoryBaleSequences,
  baleLabelPrints,
  baleRecodeSessions,
  baleRecodeItems,
} from "@shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";
import { relabelRows } from "../../../routes/factory/docs-users/registerBaleRelabelValidateRoute";

export const applyRelabelInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: relabelRows,
    printFormat: z.string().nullable().optional(),
    designColor: z.string().nullable().optional(),
    filename: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

/** A refused apply: rolled back and answered with this status and code. */
export class BaleRelabelRefusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export const listRefs = (refs: string[]) =>
  `${refs.slice(0, 5).join(", ")}${refs.length > 5 ? ` +${refs.length - 5} more` : ""}`;

export async function applyRelabelTx(
  tx: DbTransaction,
  {
    companyId,
    userId,
    refCodes,
    printFormat,
    designColor,
    filename,
    totalRows,
  }: {
    companyId: number;
    userId: string | null;
    refCodes: string[];
    printFormat?: string | null;
    designColor?: string | null;
    filename?: string | null;
    totalRows: number;
  }
) {
  // 1. Fetch bales to recode
  const baleRows = await tx
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      productName: factoryBales.productName,
      articleCode: factoryBales.articleCode,
      weightKg: factoryBales.weightKg,
      status: factoryBales.status,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.referenceNumber, refCodes)));

  const baleMap = new Map(baleRows.map((b) => [b.referenceNumber, b]));
  const notFound = refCodes.filter((r) => !baleMap.has(r));
  if (notFound.length > 0) {
    // A reference that an earlier relabel of this company replaced is a conflict, not a missing bale.
    const relabelled = await tx
      .selectDistinct({ ref: baleRecodeItems.oldReferenceCode })
      .from(baleRecodeItems)
      .innerJoin(baleRecodeSessions, eq(baleRecodeSessions.id, baleRecodeItems.sessionId))
      .where(and(eq(baleRecodeSessions.companyId, companyId), inArray(baleRecodeItems.oldReferenceCode, notFound)));
    const relabelledRefs = new Set(relabelled.map((r) => r.ref));
    const missing = notFound.filter((r) => !relabelledRefs.has(r));
    if (missing.length > 0) {
      throw new BaleRelabelRefusal(404, "BALE_RELABEL_NOT_FOUND", `Bales not found: ${listRefs(missing)}`);
    }
    throw new BaleRelabelRefusal(
      409,
      "BALE_RELABEL_ALREADY_RELABELLED",
      `Bales already relabelled: ${listRefs(notFound)}`
    );
  }

  // 2. Allocate sequential new REF codes
  const count = refCodes.length;
  const [seqRow] = await tx
    .select({ nextNumber: factoryBaleSequences.nextNumber })
    .from(factoryBaleSequences)
    .where(eq(factoryBaleSequences.companyId, companyId))
    .for("update");

  const dbMaxResult = await tx.execute(sql`SELECT ${anyBaleReferenceMaxSql(companyId, 199999)} AS maxnum`);
  const dbMaxRow = Array.isArray(dbMaxResult) ? dbMaxResult[0] : (dbMaxResult?.rows?.[0] ?? {});
  const dbMax = Number(dbMaxRow?.maxnum ?? 199999);
  const storedNext = seqRow?.nextNumber ?? 300000;
  const nextNumber = Math.max(storedNext, dbMax + 1, 300000);

  const newRefs: string[] = [];
  for (let i = 0; i < count; i++) {
    newRefs.push(`REF${String(nextNumber + i).padStart(6, "0")}`);
  }

  // Upsert sequence
  if (seqRow) {
    await tx
      .update(factoryBaleSequences)
      .set({ nextNumber: nextNumber + count })
      .where(eq(factoryBaleSequences.companyId, companyId));
  } else {
    await tx.insert(factoryBaleSequences).values({ companyId, nextNumber: nextNumber + count });
  }

  // 3. Update factory_bales referenceNumber
  type RecodeBale = NonNullable<ReturnType<typeof baleMap.get>>;
  const recodeMap: { oldRef: string; newRef: string; bale: RecodeBale }[] = refCodes.map((oldRef, i) => {
    const bale = baleMap.get(oldRef);
    // Unreachable: the notFound guard above throws when any refCode is
    // absent from baleMap. An internal code, not user-facing copy.
    if (!bale) throw new Error("bale_recode_row_missing");
    return { oldRef, newRef: newRefs[i], bale };
  });

  for (const { oldRef, newRef } of recodeMap) {
    await tx
      .update(factoryBales)
      .set({ referenceNumber: newRef, updatedAt: new Date() })
      .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.referenceNumber, oldRef)));

    // Also update bale_label_prints if the old ref is there
    await tx
      .update(baleLabelPrints)
      .set({ referenceNumber: newRef })
      .where(and(eq(baleLabelPrints.companyId, companyId), eq(baleLabelPrints.referenceNumber, oldRef)));
  }

  // 4. Write audit session
  const [session] = await tx
    .insert(baleRecodeSessions)
    .values({
      companyId,
      performedBy: userId || null,
      uploadedFilename: filename || null,
      printFormat: printFormat || "A4",
      designColor: designColor || null,
      totalRows: totalRows,
      validRows: recodeMap.length,
      invalidRows: totalRows - recodeMap.length,
    })
    .returning({ id: baleRecodeSessions.id });

  // 5. Write audit items
  const itemValues = recodeMap.map(({ oldRef, newRef, bale }) => ({
    sessionId: session.id,
    oldReferenceCode: oldRef,
    newReferenceCode: newRef,
    productName: bale.productName || bale.articleCode || null,
    articleCode: bale.articleCode || null,
    weightKg: bale.weightKg || null,
    status: "SUCCESS",
    errorMessage: null,
  }));
  await tx.insert(baleRecodeItems).values(itemValues);

  return {
    sessionId: session.id,
    items: recodeMap.map(({ oldRef, newRef, bale }) => ({
      oldRef,
      newRef,
      productName: bale.productName || bale.articleCode || "Unknown",
      articleCode: bale.articleCode || "",
      weightKg: bale.weightKg || "0",
    })),
  };
}
