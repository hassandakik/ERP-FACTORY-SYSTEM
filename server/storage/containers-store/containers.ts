import { eq, and, asc, inArray, sql, ne, or } from "drizzle-orm";
import { db } from "../../db";
import * as schema from "@shared/schema";
import type { Container, InsertContainer, PurchaseOrder } from "@shared/schema";
import { getTableColumns } from "drizzle-orm";
import { enrichContainerListOffloadingCost } from "../../services/containers/enrichContainerListOffloadingCost";
import { projectLinkedContainerList } from "../../services/containers/projectLinkedContainerList";
import { linkedDestinationSaleExists, linkedSaleSupplier } from "../../services/containers/linkedContainerSaleRead";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

/** The canonical physical container is owned by the source Properties company,
 * but it is also visible to the active linked destination company. */
export async function getAllContainers(
  companyId: number
): Promise<Array<Container & { linkedParentCompanyName: string | null }>> {
  const hasTradeTable = await hasIntercompanyTradesTable();
  const rows = await db
    .select({
      ...getTableColumns(schema.containers),
      linkedParentCompanyName: hasTradeTable
        ? sql<string | null>`(
            SELECT parent.name FROM intercompany_trades trade
            JOIN companies parent ON parent.id = trade.source_company_id
            WHERE trade.physical_container_id = "containers"."id"
              AND trade.destination_company_id = ${companyId}
              AND trade.state = 'active' LIMIT 1
          )`
        : sql<string | null>`NULL::text`,
    })
    .from(schema.containers)
    .where(
      hasTradeTable
        ? or(
            eq(schema.containers.companyId, companyId),
            sql`EXISTS (
              SELECT 1 FROM intercompany_trades trade
              WHERE trade.physical_container_id = "containers"."id"
                AND trade.source_company_id = "containers"."company_id"
                AND trade.destination_company_id = ${companyId}
                AND trade.state = 'active'
            )`
          )
        : eq(schema.containers.companyId, companyId)
    )
    .orderBy(asc(schema.containers.containerNumber));
  return projectLinkedContainerList(rows, companyId);
}

export async function getActiveContainers(companyId: number): Promise<Array<Container & { offloadingCost: string }>> {
  const hasTradeTable = await hasIntercompanyTradesTable();
  const rows = await db
    .select({
      ...getTableColumns(schema.containers),
      linkedParentCompanyName: hasTradeTable
        ? sql<
            string | null
          >`(SELECT parent.name FROM intercompany_trades trade JOIN companies parent ON parent.id = trade.source_company_id WHERE trade.physical_container_id = "containers"."id" AND trade.destination_company_id = ${companyId} AND trade.state = 'active' LIMIT 1)`
        : sql<string | null>`NULL::text`,
      // Destination company (or companies) this source company's container was imported for.
      linkedDestinationCompanyName: hasTradeTable
        ? sql<
            string | null
          >`(SELECT string_agg(DISTINCT dest.name, ', ') FROM intercompany_trades trade JOIN companies dest ON dest.id = trade.destination_company_id WHERE trade.physical_container_id = "containers"."id" AND trade.source_company_id = ${companyId} AND trade.state = 'active')`
        : sql<string | null>`NULL::text`,
    })
    .from(schema.containers)
    .where(
      and(
        hasTradeTable
          ? or(
              eq(schema.containers.companyId, companyId),
              sql`EXISTS (SELECT 1 FROM intercompany_trades trade WHERE trade.physical_container_id = "containers"."id" AND trade.destination_company_id = ${companyId} AND trade.state = 'active')`
            )
          : eq(schema.containers.companyId, companyId),
        ne(schema.containers.status, "SOLD"),
        hasTradeTable ? sql`NOT (${linkedDestinationSaleExists(companyId)})` : undefined
      )
    )
    .orderBy(asc(schema.containers.containerNumber));
  return enrichContainerListOffloadingCost(rows, companyId);
}

export async function getSoldContainers(companyId: number) {
  const hasTradeTable = await hasIntercompanyTradesTable();
  const ownSold = and(eq(schema.containers.companyId, companyId), eq(schema.containers.status, "SOLD"));
  const condition = hasTradeTable ? or(ownSold, linkedDestinationSaleExists(companyId)) : ownSold;
  return await db
    .select({
      containerId: schema.containers.id,
      containerNumber: schema.containers.containerNumber,
      supplierId: hasTradeTable ? linkedSaleSupplier(companyId) : schema.containers.supplierId,
      status: sql<string>`'SOLD'`,
      importDate: schema.containers.importDate,
      itemsTotal: schema.containers.itemsTotal,
      chargesTotal: schema.containers.chargesTotal,
      grandTotal: schema.containers.grandTotal,
      saleId: schema.containerSales.id,
      customerId: schema.containerSales.customerId,
      customerName: schema.customers.legalName,
      saleDate: schema.containerSales.saleDate,
      containerCost: schema.containerSales.containerCost,
      commission: schema.containerSales.commission,
      commissionAccountId: schema.containerSales.commissionAccountId,
      totalAmount: schema.containerSales.totalAmount,
      notes: schema.containerSales.notes,
    })
    .from(schema.containers)
    .innerJoin(
      schema.containerSales,
      and(eq(schema.containers.id, schema.containerSales.containerId), eq(schema.containerSales.companyId, companyId))
    )
    .innerJoin(schema.customers, eq(schema.containerSales.customerId, schema.customers.id))
    .where(condition)
    .orderBy(sql`${schema.containerSales.saleDate} DESC`);
}

export async function getContainerById(id: number): Promise<Container | undefined> {
  const [container] = await db.select().from(schema.containers).where(eq(schema.containers.id, id));
  return container;
}

/** The given containers in one query; unknown ids are left out. */
export async function getContainersByIds(ids: Iterable<number>): Promise<Container[]> {
  const wanted = [...new Set(ids)];
  return wanted.length ? await db.select().from(schema.containers).where(inArray(schema.containers.id, wanted)) : [];
}

export async function getContainerByIdForCompany(id: number, companyId: number): Promise<Container | undefined> {
  const [container] = await db
    .select()
    .from(schema.containers)
    .where(and(eq(schema.containers.id, id), eq(schema.containers.companyId, companyId)));
  return container;
}

export async function getContainerByNumber(containerNumber: string): Promise<Container | undefined> {
  const [container] = await db
    .select()
    .from(schema.containers)
    .where(eq(schema.containers.containerNumber, containerNumber));
  return container;
}

export async function createContainer(container: InsertContainer): Promise<Container> {
  const [created] = await db.insert(schema.containers).values(container).returning();
  return created;
}

export async function updateContainer(id: number, updates: Partial<InsertContainer>): Promise<Container> {
  const [updated] = await db.update(schema.containers).set(updates).where(eq(schema.containers.id, id)).returning();
  return updated;
}

// ---------------------------------------------------------------------------
// Purchase Orders
// ---------------------------------------------------------------------------

export async function getAllPurchaseOrders(companyId: number): Promise<PurchaseOrder[]> {
  return await db
    .select()
    .from(schema.purchaseOrders)
    .where(eq(schema.purchaseOrders.companyId, companyId))
    .orderBy(asc(schema.purchaseOrders.poNumber));
}

export async function getPurchaseOrderById(id: number): Promise<PurchaseOrder | undefined> {
  const [po] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, id));
  return po;
}

export async function getPurchaseOrderByIdForCompany(
  id: number,
  companyId: number
): Promise<PurchaseOrder | undefined> {
  const [po] = await db
    .select()
    .from(schema.purchaseOrders)
    .where(and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.companyId, companyId)));
  return po;
}

export async function getPurchaseOrdersByContainer(containerId: number): Promise<PurchaseOrder[]> {
  return await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.containerId, containerId));
}

export async function getPurchaseOrdersByContainerForCompany(
  containerId: number,
  companyId: number
): Promise<PurchaseOrder[]> {
  return await db
    .select()
    .from(schema.purchaseOrders)
    .where(and(eq(schema.purchaseOrders.containerId, containerId), eq(schema.purchaseOrders.companyId, companyId)));
}
export async function getPurchaseOrdersBySupplier(supplierId: number, companyId: number) {
  return await db
    .select({
      id: schema.purchaseOrders.id,
      poNumber: schema.purchaseOrders.poNumber,
      companyId: schema.purchaseOrders.companyId,
      containerId: schema.purchaseOrders.containerId,
      containerNumber: schema.containers.containerNumber,
      importDate: schema.containers.importDate,
      itemsTotal: schema.purchaseOrders.itemsTotal,
      freight: schema.purchaseOrders.freight,
      surcharge: schema.purchaseOrders.surcharge,
      fumigation: schema.purchaseOrders.fumigation,
      documentCharges: schema.purchaseOrders.documentCharges,
      discount: schema.purchaseOrders.discount,
      otherCharges: schema.purchaseOrders.otherCharges,
      currency: schema.purchaseOrders.currency,
      createdAt: schema.purchaseOrders.createdAt,
      voucherId: schema.purchaseOrders.voucherId,
    })
    .from(schema.purchaseOrders)
    .leftJoin(schema.containers, eq(schema.purchaseOrders.containerId, schema.containers.id))
    .where(and(eq(schema.purchaseOrders.supplierId, supplierId), eq(schema.purchaseOrders.companyId, companyId)))
    .orderBy(sql`${schema.purchaseOrders.createdAt} DESC`);
}
