import { eq, and, desc } from "drizzle-orm";
import { db } from "../../db";
import * as schema from "@shared/schema";
import type {} from "@shared/schema";

export async function getContainerSales(companyId: number): Promise<schema.ContainerSale[]> {
  return await db
    .select()
    .from(schema.containerSales)
    .where(eq(schema.containerSales.companyId, companyId))
    .orderBy(desc(schema.containerSales.saleDate));
}

export async function getContainerSaleByContainerId(
  containerId: number,
  companyId: number
): Promise<schema.ContainerSale | undefined> {
  const [sale] = await db
    .select()
    .from(schema.containerSales)
    .where(and(eq(schema.containerSales.containerId, containerId), eq(schema.containerSales.companyId, companyId)));
  return sale;
}

export async function getContainerSalesByCustomer(
  customerId: number,
  companyId: number
): Promise<schema.ContainerSale[]> {
  return await db
    .select()
    .from(schema.containerSales)
    .where(and(eq(schema.containerSales.customerId, customerId), eq(schema.containerSales.companyId, companyId)))
    .orderBy(desc(schema.containerSales.saleDate));
}
