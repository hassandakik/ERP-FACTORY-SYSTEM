// Extracted from ./allocateAutomaticPriorityBaleTx.ts
import { and, eq, isNull, sql } from "drizzle-orm";
import { firstRow } from "../../../../lib/queryResult";
import { factoryBales, factorySettings } from "@shared/schema";
import { type PriorityScanTransaction } from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";

export async function isNonBalePriorityProductTx(
  tx: PriorityScanTransaction,
  companyId: number,
  productId: number | null | undefined
): Promise<boolean> {
  if (!productId) return false;
  const result = firstRow(
    await tx.execute(sql`
    SELECT 1 FROM factory_settings WHERE company_id = ${companyId}
      AND COALESCE(extra_settings->'nonBalePriorityProductIds','[]'::jsonb) @> jsonb_build_array(${productId}::integer)
    LIMIT 1`)
  );
  return Boolean(result);
}

export interface AutomaticPriorityAllocation {
  baleId: number;
  referenceNumber: string;
  orderId: number;
  priority: number;
  color: string;
  source: "stock-entry" | "reprint" | "manual";
  existing: boolean;
}

/** Read directly in the write transaction; never rely on the 30s settings cache. */
export async function automaticPriorityModeEnabled(tx: PriorityScanTransaction, companyId: number) {
  const [settings] = await tx
    .select({ extraSettings: factorySettings.extraSettings })
    .from(factorySettings)
    .where(eq(factorySettings.companyId, companyId));
  return ((settings?.extraSettings || {}) as Record<string, unknown>).automaticPriorityPrintingEnabled === true;
}

/** A bale already on a loading keeps that loading's color, from its scan history or its configured color. */
async function linkedPriorityAllocationTx(
  tx: PriorityScanTransaction,
  {
    referenceNumber,
    companyId,
    baleId,
    linked,
  }: { referenceNumber: string; companyId: number; baleId: number; linked: { orderId: number } }
) {
  const prior = firstRow(
    await tx.execute(sql`
      SELECT priority, color FROM factory_priority_scan_history
       WHERE company_id = ${companyId} AND bale_id = ${baleId}
         AND order_id = ${linked.orderId} AND reversed_at IS NULL
       ORDER BY id ASC LIMIT 1
    `)
  ) as { priority: number; color: string } | undefined;
  if (!prior) {
    // A bale can already be attached to a configured priority loading
    // without a scan history record (for example, an older/manual loading).
    // Use ONLY this exact container's configured color, never a different
    // currently active priority queue target. Do not create or rewrite history.
    const configured = firstRow(
      await tx.execute(sql`
        SELECT priority, color FROM customer_order_priority_scan_configs
         WHERE company_id = ${companyId} AND order_id = ${linked.orderId}
         ORDER BY id DESC LIMIT 1
      `)
    ) as { priority: number; color: string } | undefined;
    if (!configured)
      return { done: true as const, value: null satisfies Awaited<Promise<AutomaticPriorityAllocation | null>> }; // Ordinary non-priority container.
    validateAllocationColor(configured.color, linked.orderId);
    return {
      done: true as const,
      value: {
        baleId,
        referenceNumber,
        orderId: Number(linked.orderId),
        priority: Number(configured.priority),
        color: configured.color,
        source: "manual",
        existing: true,
      } satisfies Awaited<Promise<AutomaticPriorityAllocation | null>>,
    };

    function validateAllocationColor(color: string | null | undefined, orderId: number | string) {
      if (!color || !/^#[0-9a-fA-F]{6}$/.test(color.trim())) {
        throw new Error(
          `Bale ${referenceNumber} is on priority loading ${orderId} but its configured color is invalid.`
        );
      }
    }
  }
  return {
    done: true as const,
    value: {
      baleId,
      referenceNumber,
      orderId: Number(linked.orderId),
      priority: Number(prior.priority),
      color: prior.color,
      source: "manual",
      existing: true,
    } satisfies Awaited<Promise<AutomaticPriorityAllocation | null>>,
  };
}

export async function resolvePriorityAllocationBaleTx(
  args: {
    companyId: number;
    baleId: number;
    username: string | null;
    userId: string | null;
    source: "stock-entry" | "reprint";
  },
  tx: PriorityScanTransaction
) {
  const { companyId, baleId, username, userId, source } = args;
  const [bale] = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.id, baleId), eq(factoryBales.companyId, companyId), isNull(factoryBales.deletedAt)))
    .limit(1);
  if (!bale) return { done: true as const, value: null satisfies Awaited<Promise<AutomaticPriorityAllocation | null>> };
  // An active snapshot has a company/bale uniqueness boundary. Reprinting an existing
  // allocation uses its original priority/color even after the queue changes.
  const existing = firstRow(
    await tx.execute(sql`
    SELECT order_id AS "orderId", priority, color, allocation_source AS "source",
           reversed_at AS "reversedAt"
      FROM factory_priority_auto_allocations
     WHERE company_id = ${companyId} AND bale_id = ${baleId}
       AND reversed_at IS NULL
     LIMIT 1
  `)
  ) as
    | { orderId: number; priority: number; color: string; source: "stock-entry" | "reprint"; reversedAt: string | null }
    | undefined;
  if (existing) {
    // The snapshot is authoritative only while the bale is still on that
    // loading. Exchanges and loading cancellations detach the link without
    // going through physical deletion; never reprint such a bale in its old
    // loading's color. Close the stale snapshot and route it like any other.
    const stillLinked = firstRow(
      await tx.execute(sql`
      SELECT cob.id FROM customer_order_bales cob
        JOIN customer_orders co ON co.id = cob.order_id
       WHERE (cob.bale_id = ${baleId} OR (cob.bale_reference = ${bale.referenceNumber} AND cob.bale_id IS NULL)) AND cob.order_id = ${existing.orderId}
         AND co.company_id = ${companyId} AND co.status <> 'CANCELLED' AND co.deleted_at IS NULL
       LIMIT 1
    `)
    );
    if (stillLinked) {
      return {
        done: true as const,
        value: {
          baleId,
          referenceNumber: bale.referenceNumber,
          orderId: Number(existing.orderId),
          priority: Number(existing.priority),
          color: existing.color,
          source: existing.source,
          existing: true,
        } satisfies Awaited<Promise<AutomaticPriorityAllocation | null>>,
      };
    }
    const staleReason = "Loading link removed outside physical deletion";
    await tx.execute(sql`
      UPDATE factory_priority_auto_allocations
         SET reversed_at = now(), reversed_by = 'system:link-removed', reversal_reason = ${staleReason}
       WHERE company_id = ${companyId} AND bale_id = ${baleId} AND reversed_at IS NULL
    `);
    await tx.execute(sql`
      UPDATE factory_priority_scan_history
         SET reversed_at = now(), reversed_by = 'system:link-removed', reversal_reason = ${staleReason}
       WHERE company_id = ${companyId} AND bale_id = ${baleId} AND order_id = ${existing.orderId}
         AND reversed_at IS NULL
    `);
  }

  // Never move a bale previously scanned manually or assigned to another order.
  const linked = firstRow(
    await tx.execute(sql`
    SELECT cob.order_id AS "orderId", co.status
      FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id
     WHERE (cob.bale_id = ${baleId} OR (cob.bale_reference = ${bale.referenceNumber} AND cob.bale_id IS NULL)) AND co.company_id = ${companyId}
       AND co.status <> 'CANCELLED' AND co.deleted_at IS NULL
     LIMIT 1
  `)
  ) as { orderId: number; status: string } | undefined;
  if (linked) {
    return await linkedPriorityAllocationTx(tx, { referenceNumber: bale.referenceNumber, companyId, baleId, linked });
  }

  // Exclusions apply only to future allocation; never strip a color from a
  // bale that is already physically linked to a loading with saved priority history.
  if (await isNonBalePriorityProductTx(tx, companyId, bale.productId))
    return { done: true as const, value: null satisfies Awaited<Promise<AutomaticPriorityAllocation | null>> };

  // OFF prevents NEW automatic allocation, but must never erase the original
  // label destination/color for a bale that was assigned while ON.
  if (!(await automaticPriorityModeEnabled(tx, companyId)))
    return { done: true as const, value: null satisfies Awaited<Promise<AutomaticPriorityAllocation | null>> };
  if (bale.status !== "IN_STOCK" || !bale.erpLocationId)
    return { done: true as const, value: null satisfies Awaited<Promise<AutomaticPriorityAllocation | null>> };
  return { done: false as const, companyId, baleId, username, userId, source, bale };
}
