/** Locking, checks and label relinking used when a bale's product is changed. */
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { baleLabelPrints, customerOrderBales, customerOrders, factoryBales } from "@shared/schema";
import type { DbTransaction } from "../../db";

type Bale = typeof factoryBales.$inferSelect;

function conflictingBale(bale: Bale | undefined, linked: Bale, normalizedRef: string) {
  return (
    (bale && bale.id !== linked.id) ||
    String(linked.referenceNumber ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "") !== normalizedRef
  );
}

export function verifyBaleUpdate(
  updated: Pick<Bale, "productId" | "articleCode" | "productName"> | undefined,
  productId: number,
  newArticleCode: Bale["articleCode"],
  newProductName: Bale["productName"]
) {
  if (
    !updated ||
    updated.productId !== productId ||
    updated.articleCode !== newArticleCode ||
    updated.productName !== newProductName
  )
    throw new Error("Bale product update did not persist");
}

export const AMBIGUOUS_REFERENCE = {
  status: 409,
  body: {
    message: "Conflicting bale references; reconcile the label link before changing the product.",
    code: "AMBIGUOUS_REFERENCE",
  },
};

/**
 * Locks the physical bale behind a reference together with its label, or says
 * why its product cannot be changed.
 */
export async function lockChangeableBale(tx: DbTransaction, companyId: number, normalizedRef: string) {
  const labelMatches = await tx
    .select()
    .from(baleLabelPrints)
    .where(
      and(
        eq(baleLabelPrints.companyId, companyId),
        sql`regexp_replace(lower(coalesce(${baleLabelPrints.referenceNumber}::text, '')), '[^[:alnum:]]+', '', 'g') = ${normalizedRef}`
      )
    )
    .limit(2)
    .for("update");
  const directMatches = await tx
    .select()
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        sql`regexp_replace(lower(coalesce(${factoryBales.referenceNumber}::text, '')), '[^[:alnum:]]+', '', 'g') = ${normalizedRef}`
      )
    )
    .limit(2)
    .for("update");
  const matchesLabelMatchesDirect = () => labelMatches.length > 1 || directMatches.length > 1;
  if (matchesLabelMatchesDirect()) return { failure: AMBIGUOUS_REFERENCE };
  const label = labelMatches[0];
  let bale = directMatches[0];
  if (label?.productionBaleId != null) {
    const [linked] = await tx
      .select()
      .from(factoryBales)
      .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, label.productionBaleId)))
      .limit(1)
      .for("update");
    if (linked) {
      if (conflictingBale(bale, linked, normalizedRef)) return { failure: AMBIGUOUS_REFERENCE };
      bale = linked;
    }
  }
  if (!bale) return { failure: { status: 404, body: { message: "Bale not found for this reference" } } };
  if (bale.status === "LOST")
    return { failure: { status: 409, body: { message: "Recover the lost bale before changing its product." } } };
  // Never modify the product of a bale already assigned to a live
  // loading or a posted sale; release/correct that order first.
  const orders = await tx
    .select({ status: customerOrders.status })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderBales.orderId))
    .where(
      and(
        eq(customerOrders.companyId, companyId),
        isNull(customerOrders.deletedAt),
        or(
          eq(customerOrderBales.baleId, bale.id),
          sql`regexp_replace(lower(coalesce(${customerOrderBales.baleReference}::text, '')), '[^[:alnum:]]+', '', 'g') = ${normalizedRef}`
        )
      )
    );
  if (orders.some((order) => order.status !== "CANCELLED")) {
    return {
      failure: {
        status: 409,
        body: {
          message:
            "This bale is linked to an active or locked order. Release or correct the order before changing its product.",
        },
      },
    };
  }

  return { failure: null, bale, labelMatches };
}

export async function relinkLabels(
  tx: DbTransaction,
  companyId: number,
  { baleId, productId, newArticleCode }: { baleId: number; productId: number; newArticleCode: string },
  labels: Array<{ id: number }>
) {
  if (!labels.length) return;
  const updatedLabels = await tx
    .update(baleLabelPrints)
    .set({
      productionBaleId: baleId,
      articleCode: newArticleCode,
      productId,
    })
    .where(
      and(
        eq(baleLabelPrints.companyId, companyId),
        inArray(
          baleLabelPrints.id,
          labels.map((row) => row.id)
        )
      )
    )
    .returning({
      id: baleLabelPrints.id,
      productionBaleId: baleLabelPrints.productionBaleId,
      productId: baleLabelPrints.productId,
      articleCode: baleLabelPrints.articleCode,
    });
  const hasLinkedLabelProductUpdate = () =>
    updatedLabels.length !== labels.length ||
    updatedLabels.some(
      (row) => row.productionBaleId !== baleId || row.productId !== productId || row.articleCode !== newArticleCode
    );
  if (hasLinkedLabelProductUpdate()) throw new Error("Linked label product update did not persist");
}
