import { importedBaleIdentity } from "./importedBaleIdentity";
import type { DbTransaction } from "../../../../db";
// Extracted from ./bulk-import.ts
import type { Request, Response } from "express";
import { db } from "../../../../db";
import { recalculateOrderTotals } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { normalizeLoadingArticleCode } from "../../../../services/factory/customer-orders/bale-scanning/proformaScanPolicy";
import { getProformaCapacitySnapshot } from "../../../../services/factory/customer-orders/proforma-capacity/proformaCapacity";
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { evaluateProformaArticleCapacity } from "../../../../services/factory/customer-orders/proformaCapacityEnforcement";
import { factoryBales, customerProformaLines, customerOrders, customerOrderBales } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { resultRows, firstRow } from "../../../../lib/queryResult";
import {
  resolveScannedBalePrice,
  type ScannedBaleProformaPrice,
} from "../../../../services/factory/customer-orders/bale-scanning/scannedBalePrice";
import { bulkImportStep } from "./bulkImportStep";
import { operationalLocationAllowed } from "@shared/factoryOperationalLocation";
import { isBaleOnOrderTx } from "./orderBaleMembershipTx";
import { orderAnswer } from "../bookingInfo";

export async function bulkImportOrderBales(req: Request, res: Response) {
  const bulkImportCounters = await bulkImportStep({ req, res });
  if (bulkImportCounters.done) return { done: true as const, value: bulkImportCounters.value };
  const {
    hasRefNumbers,
    locationPolicy,
    refNumbersRaw,
    order,
    companyId,
    orderId,
    alreadyAddedBaleIds,
    allProducts,
    ignoreProforma,
    parsedLocationId,
    scannerName,
    notFoundRefs,
    items,
    notFound,
  } = bulkImportCounters;

  // ── REF-NUMBER / REF-CODE MODE ──────────────────────────────────────────
  if (hasRefNumbers) {
    const refNumbers = refNumbersRaw as string[];
    for (const rawRef of refNumbers) {
      const refNum = String(rawRef).trim();
      if (!refNum) continue;

      // Per-refNum tx: lock the bale with SELECT FOR UPDATE, then insert
      // the join row + flip status atomically. Two concurrent bulk-imports
      // referencing the same physical bale will block at the lock; only
      // one will see status='IN_STOCK', the other will skip.
      const refResult = await db.transaction(async (tx) => {
        // Proforma lock first, then the order row, then the bale row —
        // the ordering every capacity-changing writer follows, so an import
        // racing a scan or a finalization waits rather than measuring
        // capacity mid-write.
        if (order.proformaIdUsed) {
          await acquireProformaCapacityTransactionLock(tx, {
            companyId,
            proformaId: order.proformaIdUsed,
          });
        }

        const [currentOrder] = await tx
          .select({
            status: customerOrders.status,
            deletedAt: customerOrders.deletedAt,
            proformaIdUsed: customerOrders.proformaIdUsed,
          })
          .from(customerOrders)
          .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)))
          .for("update");
        const isOrderUnavailable = () =>
          !currentOrder ||
          currentOrder.deletedAt ||
          currentOrder.proformaIdUsed !== order.proformaIdUsed ||
          (currentOrder.proformaIdUsed && currentOrder.status === "PENDING_VERIFICATION") ||
          !["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(currentOrder.status);
        if (isOrderUnavailable()) {
          return { kind: "notFound" as const };
        }
        // Try referenceNumber first, then fall back to baleCode
        const resolveEqFactoryBalesCompany = () =>
          and(
            eq(factoryBales.companyId, companyId),
            eq(factoryBales.referenceNumber, refNum),
            locationPolicy.restricted ? eq(factoryBales.erpLocationId, parsedLocationId) : undefined,
            eq(factoryBales.status, "IN_STOCK")
          );
        let [bale] = await tx.select().from(factoryBales).where(resolveEqFactoryBalesCompany()).for("update");
        if (!bale) {
          const resolveSelectFactoryBalesWhere = () =>
            tx
              .select()
              .from(factoryBales)
              .where(
                and(
                  eq(factoryBales.companyId, companyId),
                  eq(factoryBales.baleCode, refNum),
                  locationPolicy.restricted ? eq(factoryBales.erpLocationId, parsedLocationId) : undefined,
                  eq(factoryBales.status, "IN_STOCK")
                )
              );
          [bale] = await resolveSelectFactoryBalesWhere().for("update");
        }

        if (!bale || !operationalLocationAllowed(locationPolicy, bale.erpLocationId))
          return { kind: "notFound" as const };
        if (await isBaleOnOrderTx(tx, orderId, bale.id)) return { kind: "skipDuplicate" as const };

        const { effectiveArticleCode, articleCode, baleName, sellingPrice } = importedBaleIdentity(bale, allProducts);
        if (order.proformaIdUsed && !ignoreProforma) {
          const capacity = await getProformaCapacitySnapshot(tx, {
            companyId,
            proformaId: order.proformaIdUsed,
            currentOrderId: orderId,
          });
          if (exceedsProformaCapacity(capacity, effectiveArticleCode)) {
            return { kind: "notFound" as const };
          }
        }

        // Universal cross-order duplicate check: block if this bale is already in any other
        // active (non-CANCELLED) order regardless of V5/non-V5 type.
        const bulkCrossOrderCheck = await tx.execute(
          sql`SELECT cob.order_id FROM customer_order_bales cob
                  JOIN customer_orders co ON co.id = cob.order_id
                  WHERE cob.bale_id = ${bale.id}
                    AND co.status != 'CANCELLED'
                    AND co.company_id = ${companyId}
                    AND co.deleted_at IS NULL
                    AND cob.order_id != ${orderId}
                  LIMIT 1`
        );
        const bulkCrossOrderRow = firstRow(bulkCrossOrderCheck);
        if (bulkCrossOrderRow) return { kind: "notFound" as const };
        let proformaPrice: ScannedBaleProformaPrice | null = null;
        if (order.proformaIdUsed) {
          const [pl] = await tx
            .select()
            .from(customerProformaLines)
            .where(
              and(
                eq(customerProformaLines.proformaId, order.proformaIdUsed),
                sql`LOWER(TRIM(${customerProformaLines.articleCode})) = ${normalizeLoadingArticleCode(effectiveArticleCode)}`
              )
            );
          const resolvePl = () => pl ?? null;
          proformaPrice = resolvePl();
        }
        let containerPrice: string | undefined;
        if (order.proformaIdUsed && effectiveArticleCode) {
          const extra = await loadExtra(tx, companyId, orderId, effectiveArticleCode);
          // Container-local agreed price wins over the reusable proforma.
          containerPrice = extra?.price;
        }
        const priceUsed = resolveScannedBalePrice({
          weightKg: bale.weightKg,
          containerPrice,
          proformaPrice,
          sellingPrice,
        });
        const resolveLocationId = () => bale.erpLocationId ?? parsedLocationId;
        await tx.insert(customerOrderBales).values({
          orderId,
          baleId: bale.id,
          baleReference: bale.referenceNumber,
          locationId: resolveLocationId(),
          weight: bale.weightKg,
          articleCode,
          baleName,
          priceUsed,
          scannedBy: scannerName,
        });

        // V5 guard: proformaIdUsed IS NOT NULL
        // V5 bales remain IN_STOCK during loading — only legacy V2/V3 orders set RESERVED_FOR_ORDER.
        if (!order.proformaIdUsed) {
          await tx
            .update(factoryBales)
            .set({ status: "RESERVED_FOR_ORDER", updatedAt: new Date() })
            .where(eq(factoryBales.id, bale.id));
        }

        return { kind: "added" as const, baleId: bale.id };
      });

      if (refResult.kind === "notFound") {
        notFoundRefs.push(refNum);
        continue;
      }
      if (refResult.kind === "skipDuplicate") continue;
      alreadyAddedBaleIds.add(refResult.baleId);
      bulkImportCounters.totalAdded++;
    }

    await recalculateOrderTotals(db, orderId);
    const updatedBales = await db.select().from(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
    const [updatedOrder] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
    return {
      done: true as const,
      value: res.json(
        orderAnswer(req.session, {
          added: bulkImportCounters.totalAdded,
          notFound: [],
          notFoundRefs,
          order: updatedOrder,
          bales: updatedBales,
        })
      ),
    };
  }
  return {
    done: false as const,
    bulkImportCounters,
    order,
    companyId,
    orderId,
    alreadyAddedBaleIds,
    allProducts,
    ignoreProforma,
    parsedLocationId,
    scannerName,
    items,
    notFound,
  };
}

async function loadExtra(tx: DbTransaction, companyId: number, orderId: number, effectiveArticleCode: string) {
  return resultRows<{ price: string }>(
    await tx.execute(sql`
                SELECT price_per_bale::text AS price
                FROM customer_order_extra_expected_lines
                WHERE company_id = ${companyId} AND order_id = ${orderId}
                  AND UPPER(TRIM(article_code)) = UPPER(TRIM(${effectiveArticleCode}))
                LIMIT 1
              `)
  )[0];
}

function exceedsProformaCapacity(
  capacity:
    | import("../../../../services/factory/customer-orders/proforma-capacity/proformaCapacityHelpers").ProformaCapacitySnapshot
    | null,
  effectiveArticleCode: string
) {
  return !capacity || !evaluateProformaArticleCapacity(capacity, effectiveArticleCode, 1, "per_loading").allowed;
}
