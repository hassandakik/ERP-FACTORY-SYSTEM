import { db } from "../../../db";
import { factoryContainers, factoryRawStock, ledgerAccounts } from "@shared/schema";
import { and, eq } from "drizzle-orm";
export function offloadContainer(companyId: number, containerId: number) {
  return db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));
}
export function linkedRawStock(companyId: number, containerId: number) {
  return db
    .select({ id: factoryRawStock.id })
    .from(factoryRawStock)
    .where(and(eq(factoryRawStock.companyId, companyId), eq(factoryRawStock.containerId, containerId)));
}
export function chargeLedgerOwner(lid: number) {
  return db.select({ companyId: ledgerAccounts.companyId }).from(ledgerAccounts).where(eq(ledgerAccounts.id, lid));
}
