// Extracted from ./allocation.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { db } from "../../../db";
import { customerProformaLines } from "@shared/schema";
import { inArray, sql } from "drizzle-orm";
import { sqlArray } from "../../../lib/sqlArray";
import { resultRows } from "../../../lib/queryResult";
import { loadV5StockAvailability } from "./loadV5StockAvailability";
import { loadV5ActiveOrdersByProforma } from "./loadV5ActiveOrdersByProforma";
import { backfillV5ExpectedLines } from "./backfillV5ExpectedLines";
import { loadV5ContainerExpectedLines } from "./loadV5ContainerExpectedLines";

type BalesByOrder = { orderId: number; articleCode: string; count: number };

function buildExpectedToLoadMap({
  ordersByProforma,
  allExpectedLines,
  loadedBalesByOrder,
}: {
  ordersByProforma: Array<{ id: number; status: string }>;
  allExpectedLines: Array<{ orderId: number; articleCode: string; expectedQty: number }>;
  loadedBalesByOrder: BalesByOrder[];
}): Map<string, number> {
  // expectedToLoad: remaining expected quantity for DRAFT + LOADING containers.
  //   DRAFT:   remaining = expected_qty          (loaded = 0 by definition)
  //   LOADING: remaining = max(expected_qty − loaded_qty, 0)
  //   PENDING_VERIFICATION / VERIFIED / FINALIZED: excluded — bales already SOLD
  //   CANCELLED: excluded
  //
  // Available Balance = stockAvailable − expectedToLoad − totalLoaded
  // This prevents showing free bales that are still needed to complete active containers.
  // V5 guard: proformaIdUsed IS NOT NULL (allExpectedLines already filtered to active V5 orders)
  const activeDraftLoadingIds = new Set(
    ordersByProforma.filter((o) => o.status === "DRAFT" || o.status === "LOADING").map((o) => o.id)
  );
  const expectedMap = new Map<string, number>();
  allExpectedLines.forEach((el) => {
    if (!activeDraftLoadingIds.has(el.orderId)) return;
    const loaded =
      loadedBalesByOrder.find((b) => b.orderId === el.orderId && b.articleCode === el.articleCode)?.count ?? 0;
    const remaining = Math.max(el.expectedQty - loaded, 0);
    expectedMap.set(el.articleCode, (expectedMap.get(el.articleCode) ?? 0) + remaining);
  });
  return expectedMap;
}

export async function loadV5StockAllocation(req: Request, res: Response) {
  const v5StockAvailability = await loadV5StockAvailability(req, res);
  if (v5StockAvailability.done) return v5StockAvailability.value;
  const {
    companyId,
    productFilter,
    customerFilter,
    proformaFilter,
    containerFilter,
    statusFilter,
    hideZero,
    search,
    pageQ,
    limitQ,
    excludedCodes,
    inStockMap,
    inLoadingMap,
    activeProformasRaw,
    proformaIds,
  } = v5StockAvailability;

  let allLines: { id: number; proformaId: number; articleCode: string; productName: string; quantity: number }[] = [];
  if (proformaIds.length > 0) {
    allLines = (
      await db
        .select({
          id: customerProformaLines.id,
          proformaId: customerProformaLines.proformaId,
          articleCode: customerProformaLines.articleCode,
          productName: customerProformaLines.productName,
          quantity: customerProformaLines.quantity,
        })
        .from(customerProformaLines)
        .where(inArray(customerProformaLines.proformaId, proformaIds))
    ).map((l) => ({ ...l, quantity: Number(l.quantity) }));
  }

  // 4. Active orders per proforma (ACTIVE_ORDER_STATUSES, excludes CANCELLED)
  type OrderRow = {
    id: number;
    proformaId: number;
    containerNumber: string | null;
    status: string;
    customerId: number;
  };
  const v5ActiveOrdersByProforma = await loadV5ActiveOrdersByProforma({ proformaIds, companyId });
  const { ordersByProforma } = v5ActiveOrdersByProforma;

  // 5. Loaded bales per order — for expandable container detail
  let loadedBalesByOrder: BalesByOrder[] = [];
  const allOrderIds = ordersByProforma.map((o) => o.id);
  if (allOrderIds.length > 0) {
    const balesRaw = await db.execute(
      sql`SELECT cob.order_id AS "orderId", fb.article_code AS "articleCode", COUNT(*)::int AS count
              FROM customer_order_bales cob
              JOIN factory_bales fb ON fb.id = cob.bale_id
              WHERE cob.order_id = ANY(${sqlArray(allOrderIds)})
              GROUP BY cob.order_id, fb.article_code`
    );
    loadedBalesByOrder = resultRows<BalesByOrder>(balesRaw).map((r) => ({
      orderId: Number(r.orderId),
      articleCode: r.articleCode,
      count: Number(r.count),
    }));
  }

  await backfillV5ExpectedLines({ proformaIds, companyId });

  const v5ContainerExpectedLines = await loadV5ContainerExpectedLines(
    { activeProformasRaw, companyId, inStockMap, inLoadingMap, ordersByProforma },
    allOrderIds,
    allLines
  );
  const { allExpectedLines, perContainerExpectedMap, customerMap, weightMap, categoryMap, allCodes, productNamesMap } =
    v5ContainerExpectedLines;

  // 9. Build per-article aggregates
  const orderCountByProforma = new Map<number, number>();
  const ordersByProformaId = new Map<number, OrderRow[]>();
  for (const o of ordersByProforma) {
    orderCountByProforma.set(o.proformaId, (orderCountByProforma.get(o.proformaId) ?? 0) + 1);
    if (!ordersByProformaId.has(o.proformaId)) ordersByProformaId.set(o.proformaId, []);
    ordersByProformaId.get(o.proformaId)?.push(o);
  }

  const expectedMap = buildExpectedToLoadMap({ ordersByProforma, allExpectedLines, loadedBalesByOrder });

  // 10. Build rows — union of all known codes (including zero-stock active products)
  const rows = Array.from(allCodes)
    .sort()
    .map((articleCode) => {
      const stockAvailable = inStockMap.get(articleCode) ?? 0;
      const totalLoaded = inLoadingMap.get(articleCode) ?? 0;
      const expectedToLoad = expectedMap.get(articleCode) ?? 0;
      const freeToPromise = stockAvailable - expectedToLoad - totalLoaded;

      // Per-proforma/per-container expandable detail
      const proformaDetails = activeProformasRaw
        .filter((p) => allLines.some((l) => l.proformaId === p.id && l.articleCode === articleCode))
        .map((p) => {
          const line = allLines.find((l) => l.proformaId === p.id && l.articleCode === articleCode);
          const lineQty = line?.quantity ?? 0;
          const linkedOrders = ordersByProformaId.get(p.id) ?? [];
          const containers = linkedOrders.map((o) => {
            const loadedBales =
              loadedBalesByOrder.find((b) => b.orderId === o.id && b.articleCode === articleCode)?.count ?? 0;
            // Phase B: use locked-in per-container expected qty from customer_order_expected_lines.
            // Falls back to lineQty if no expected line exists (e.g. order pre-dates Phase B backfill).
            const containerExpectedQty = perContainerExpectedMap.get(`${o.id}__${articleCode}`) ?? lineQty;
            const remainingQty = Math.max(containerExpectedQty - loadedBales, 0);
            return {
              orderId: o.id,
              containerName: o.containerNumber || `Order #${o.id}`,
              status: o.status,
              expectedQty: containerExpectedQty,
              loadedQty: loadedBales,
              remainingQty,
            };
          });
          // totalExpected: sum of locked-in per-container expected qty for this article
          const totalExpected = linkedOrders.reduce(
            (sum, o) => sum + (perContainerExpectedMap.get(`${o.id}__${articleCode}`) ?? lineQty),
            0
          );
          return {
            proformaId: p.id,
            proformaName: p.name,
            customerId: p.customerId,
            customerName:
              (p.customerId === null ? undefined : customerMap.get(p.customerId)) ?? `Customer #${p.customerId}`,
            lineQty,
            containerCount: linkedOrders.length,
            totalExpected,
            containers,
          };
        });

      const productName = productNamesMap[articleCode] || articleCode;
      const weightKg = weightMap.get(articleCode) ?? 0;
      const totalKg = Number((stockAvailable * weightKg).toFixed(2));
      const isGarbageOrWipers = excludedCodes.has(articleCode);
      const categoryName = categoryMap.get(articleCode) ?? "";
      return {
        articleCode,
        productName,
        categoryName,
        stockAvailable,
        totalLoaded,
        expectedToLoad,
        freeToPromise,
        totalKg,
        proformaDetails,
        isGarbageOrWipers,
      };
    });
  return {
    done: false as const,
    containerFilter,
    customerFilter,
    hideZero,
    limitQ,
    pageQ,
    productFilter,
    productNamesMap,
    proformaFilter,
    rows,
    search,
    statusFilter,
  };
}
