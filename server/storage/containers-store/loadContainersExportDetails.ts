/**
 * Everything the all-containers Excel export prints besides the container
 * rows themselves, read with one query per table for the whole set instead of
 * several queries per container, purchase order and line.
 */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import * as schema from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";

type Offload = typeof schema.containerOffloads.$inferSelect;
type OffloadItem = typeof schema.containerOffloadItems.$inferSelect;
type PurchaseOrder = typeof schema.purchaseOrders.$inferSelect;
type LineItem = typeof schema.poLineItems.$inferSelect;

export interface ContainersExportDetails {
  supplierNames: Map<number, string>;
  purchaseOrdersByContainer: Map<number, PurchaseOrder[]>;
  lineItemsByPo: Map<number, LineItem[]>;
  /** The first offload recorded for each container. */
  offloadByContainer: Map<number, Offload>;
  offloadItemsByOffload: Map<number, OffloadItem[]>;
  locationNames: Map<number, string>;
  stockItems: Map<number, { code: string | null; name: string | null }>;
}

function groupBy<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const list = groups.get(key(row));
    if (list) list.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

export async function loadContainersExportDetails(
  containers: Array<{ id: number; supplierId: number | null }>,
  companyId: number
): Promise<ContainersExportDetails> {
  const containerIds = containers.map((c) => c.id);
  const supplierIds = [...new Set(containers.map((c) => c.supplierId).filter((id): id is number => id != null))];
  // Sequential on purpose: one connection, a constant number of statements.
  const suppliers = supplierIds.length
    ? await db
        .select({ id: companyScopedSuppliers.id, legalName: companyScopedSuppliers.legalName })
        .from(companyScopedSuppliers)
        .where(and(inArray(companyScopedSuppliers.id, supplierIds), isNull(companyScopedSuppliers.deletedAt)))
    : [];
  const purchaseOrders = containerIds.length
    ? await db
        .select()
        .from(schema.purchaseOrders)
        .where(
          and(inArray(schema.purchaseOrders.containerId, containerIds), eq(schema.purchaseOrders.companyId, companyId))
        )
        .orderBy(asc(schema.purchaseOrders.id))
    : [];
  const offloads = containerIds.length
    ? await db
        .select()
        .from(schema.containerOffloads)
        .where(inArray(schema.containerOffloads.containerId, containerIds))
        .orderBy(asc(schema.containerOffloads.id))
    : [];

  const offloadByContainer = new Map<number, Offload>();
  for (const offload of offloads) {
    if (!offloadByContainer.has(offload.containerId)) offloadByContainer.set(offload.containerId, offload);
  }
  const poIds = purchaseOrders.map((po) => po.id);
  const offloadIds = [...offloadByContainer.values()].map((o) => o.id);
  const locationIds = [...new Set([...offloadByContainer.values()].map((o) => o.locationId))];
  const lineItems = poIds.length
    ? await db
        .select()
        .from(schema.poLineItems)
        .where(inArray(schema.poLineItems.poId, poIds))
        .orderBy(asc(schema.poLineItems.id))
    : [];
  const offloadItems = offloadIds.length
    ? await db
        .select()
        .from(schema.containerOffloadItems)
        .where(inArray(schema.containerOffloadItems.offloadId, offloadIds))
        .orderBy(asc(schema.containerOffloadItems.id))
    : [];
  const locations = locationIds.length
    ? await db
        .select({ id: schema.locations.id, name: schema.locations.name })
        .from(schema.locations)
        .where(inArray(schema.locations.id, locationIds))
    : [];

  const stockItemIds = [
    ...new Set(
      [...lineItems.map((item) => item.stockItemId), ...offloadItems.map((item) => item.stockItemId)].filter(
        (id): id is number => id != null
      )
    ),
  ];
  const stockItems = stockItemIds.length
    ? await db
        .select({ id: schema.stockItems.id, code: schema.stockItems.code, name: schema.stockItems.name })
        .from(schema.stockItems)
        .where(inArray(schema.stockItems.id, stockItemIds))
    : [];

  return {
    supplierNames: new Map(suppliers.map((s) => [s.id, s.legalName])),
    purchaseOrdersByContainer: groupBy(purchaseOrders, (po) => po.containerId),
    lineItemsByPo: groupBy(lineItems, (item) => item.poId),
    offloadByContainer,
    offloadItemsByOffload: groupBy(offloadItems, (item) => item.offloadId),
    locationNames: new Map(locations.map((l) => [l.id, l.name])),
    stockItems: new Map(stockItems.map((s) => [s.id, { code: s.code, name: s.name }])),
  };
}
