/**
 * Bale lookup routes.
 *
 * Article-code and reference-number lookups and the reference-scan flow used
 * by the factory floor. Extracted from baleRoutes.ts as a sub-registrar;
 * behaviour is unchanged.
 */
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { eq, and, or, sql, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { z } from "zod";
import { registerBaleLookupArticleRoutes } from "./baleLookupArticleRoutes";
import { baleLabelPrints, customerOrderBales, customerOrders, factoryBaleProducts, factoryBales } from "@shared/schema";
import { registerBaleReferenceLookupRoutes } from "./registerBaleReferenceLookupRoutes";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { writeAuditEvent } from "../../services/audit/auditService";

// The handler keeps its own message for a missing or non-numeric newProductId.
const changeReferenceProductInput = {
  params: z.strictObject({ referenceNumber: stringParam }),
  query: emptyQuery,
  body: z.strictObject({ newProductId: z.number().nullable().optional() }),
} satisfies RequestSchemas;

export function registerBaleLookupRoutes(app: Express) {
  registerBaleLookupArticleRoutes(app);

  registerBaleReferenceLookupRoutes(app);

  // Admin: Change the linked bale product (article code / product name) for a reference
  app.patch(
    "/api/lookup/reference/:referenceNumber/change-product",
    requireAuth,
    requireRole("Admin", "Owner", "Developer"),
    validateRequest(changeReferenceProductInput),
    async (req, res) => {
      try {
        const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const referenceNumber = decodeURIComponent(req.params.referenceNumber).trim().toUpperCase();
        const { newProductId } = req.body;

        if (!newProductId || typeof newProductId !== "number") {
          return res.status(400).json({ message: "newProductId (number) is required" });
        }

        // Resolve and lock the actual physical bale and its label in one transaction.
        // The barcode lookup strips punctuation; use the same reference normalization
        // here so old formatting cannot select a different record for the write.
        const normalizedRef = referenceNumber.toLowerCase().replace(/[^a-z0-9]+/g, "");
        if (!normalizedRef) return res.status(400).json({ message: "Reference number is required" });
        const result = await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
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
          const ambiguous = {
            status: 409,
            body: {
              message: "Conflicting bale references; reconcile the label link before changing the product.",
              code: "AMBIGUOUS_REFERENCE",
            },
          };
          const matchesLabelMatchesDirect = () => labelMatches.length > 1 || directMatches.length > 1;
          if (matchesLabelMatchesDirect()) return ambiguous;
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
              if (conflictingBale(bale, linked, normalizedRef)) return ambiguous;
              bale = linked;
            }
          }
          if (!bale) return { status: 404, body: { message: "Bale not found for this reference" } };
          if (bale.status === "LOST")
            return { status: 409, body: { message: "Recover the lost bale before changing its product." } };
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
              status: 409,
              body: {
                message:
                  "This bale is linked to an active or locked order. Release or correct the order before changing its product.",
              },
            };
          }

          const [newProduct] = await tx
            .select()
            .from(factoryBaleProducts)
            .where(
              and(
                eq(factoryBaleProducts.id, newProductId),
                eq(factoryBaleProducts.companyId, companyId),
                eq(factoryBaleProducts.active, true),
                isNull(factoryBaleProducts.deletedAt)
              )
            )
            .limit(1);
          if (!newProduct) return { status: 404, body: { message: "Active target product not found" } };
          const resolveNewArticleCode = () => newProduct.articleCode || newProduct.code;
          const newArticleCode = resolveNewArticleCode();
          const newBaleCode = newProduct.code;
          const newProductName = newProduct.name;

          // Repair a missing or dangling label link as well as its catalogue ID.
          // Do not retarget another valid physical bale or another reference.
          const linkedLabels = await tx
            .select()
            .from(baleLabelPrints)
            .where(and(eq(baleLabelPrints.companyId, companyId), eq(baleLabelPrints.productionBaleId, bale.id)))
            .for("update");
          if (
            linkedLabels.some((row) => row.referenceNumber.toLowerCase().replace(/[^a-z0-9]+/g, "") !== normalizedRef)
          )
            return ambiguous;
          const labels = [...new Map([...linkedLabels, ...labelMatches].map((row) => [row.id, row])).values()];
          const [updated] = await tx
            .update(factoryBales)
            .set({
              productId: newProduct.id,
              articleCode: newArticleCode,
              baleCode: newBaleCode,
              productName: newProductName,
              updatedAt: new Date(),
            })
            .where(and(eq(factoryBales.id, bale.id), eq(factoryBales.companyId, companyId)))
            .returning({
              id: factoryBales.id,
              productId: factoryBales.productId,
              articleCode: factoryBales.articleCode,
              productName: factoryBales.productName,
            });
          verifyBaleUpdate(updated, newProduct.id, newArticleCode, newProductName);
          if (labels.length) {
            const updatedLabels = await tx
              .update(baleLabelPrints)
              .set({
                productionBaleId: bale.id,
                articleCode: newArticleCode,
                productId: newProduct.id,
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
                (row) =>
                  row.productionBaleId !== bale.id ||
                  row.productId !== newProduct.id ||
                  row.articleCode !== newArticleCode
              );
            if (hasLinkedLabelProductUpdate()) throw new Error("Linked label product update did not persist");
          }
          const buildWriteAuditEventInput = (): Parameters<typeof writeAuditEvent>[0] => ({
            userId: String(req.session.userId ?? "unknown"),
            username: req.session.username || "unknown",
            companyId,
            action: "update",
            tableName: "factory_bales",
            recordId: bale.id,
            recordIdentifier: bale.referenceNumber || referenceNumber,
            changes: {
              productId: { old: bale.productId, new: newProduct.id },
              articleCode: { old: bale.articleCode, new: newArticleCode },
              productName: { old: bale.productName, new: newProductName },
              baleCode: { old: bale.baleCode, new: newBaleCode },
              linkedLabels: {
                old: labels.map((row) => ({
                  id: row.id,
                  productId: row.productId,
                  articleCode: row.articleCode,
                  productionBaleId: row.productionBaleId,
                })),
                new: labels.map((row) => ({
                  id: row.id,
                  productId: newProduct.id,
                  articleCode: newArticleCode,
                  productionBaleId: bale.id,
                })),
              },
            },
          });
          await writeAuditEvent(buildWriteAuditEventInput(), tx);
          return {
            status: 200,
            body: { message: "Bale and linked product changed", newArticleCode, newProductName, baleId: bale.id },
          };
        });
        res.status(result.status).json(result.body);
      } catch (error: unknown) {
        logger.error("Error changing bale product:", { error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

type Bale = typeof factoryBales.$inferSelect;

function conflictingBale(bale: Bale | undefined, linked: Bale, normalizedRef: string) {
  return (
    (bale && bale.id !== linked.id) ||
    String(linked.referenceNumber ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "") !== normalizedRef
  );
}

function verifyBaleUpdate(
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
