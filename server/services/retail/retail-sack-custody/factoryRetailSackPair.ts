/**
 * Phase 1: durable Factory/Retail counterparty mapping and source claims.
 * Uses the existing company-owned stock-operation table and its unique
 * (company_id, idempotency_key) constraint. No stock or vouchers are posted.
 * These transaction helpers have no HTTP entry point in Phase 1.
 */
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { companies, customers, locations, retailStockOperations, userCompanyRoles } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { getCompanyRequestRuntimeContext } from "../../security/companyRequestRuntimeContext";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { hasSackCompanyPermissionsTx, SackCompanyAccessError } from "../sackCompanyPermissions";
import { retailSackPairKey } from "./retailSackSourceIdentity.mjs";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const factoryRetailPairSchema = z.strictObject({
  factoryCompanyId: id,
  retailCompanyId: id,
  customerId: id,
  supplierId: id,
});
export type FactoryRetailPair = z.infer<typeof factoryRetailPairSchema>;
export const FACTORY_RETAIL_PAIR = "sack_factory_pair";
export const FACTORY_RETAIL_CLAIM = "sack_factory_claim";
export const RETAIL_SOURCE_RESERVATION = "sack_source_reservation";

const roleAllowed = (role: string) => hasRolePermissionIgnoringCase(role, "company.privileged");
function validatePairRequest(
  pair: Pick<FactoryRetailPair, "factoryCompanyId" | "retailCompanyId">,
  companyIds: number[]
) {
  const request = getCompanyRequestRuntimeContext();
  const database = getDatabaseScopeRuntimeContext();
  if (
    !request?.userId ||
    !roleAllowed(request.role) ||
    database?.kind !== "tenant" ||
    database.companyId !== request.companyId ||
    database.scopeMode !== "authorized-companies" ||
    pair.factoryCompanyId === pair.retailCompanyId ||
    !companyIds.includes(request.companyId) ||
    !companyIds.every((companyId) => hasAuthorizedCompany(request, database, companyId))
  ) {
    throw new SackCompanyAccessError("Both companies must be independently authorized for Factory sack linkage");
  }
  return request;
}

function hasAuthorizedCompany(
  request: NonNullable<ReturnType<typeof getCompanyRequestRuntimeContext>>,
  database: Extract<NonNullable<ReturnType<typeof getDatabaseScopeRuntimeContext>>, { kind: "tenant" }>,
  companyId: number
) {
  return (
    companyId === request.companyId ||
    (!!request.authorizedCompanyIds?.includes(companyId) && database.authorizedCompanyIds.includes(companyId))
  );
}

export async function requireAuthorizedSackPairTx(
  tx: DbTransaction,
  pair: Pick<FactoryRetailPair, "factoryCompanyId" | "retailCompanyId">,
  required: readonly string[] = ["fld_cost_price"]
) {
  const companyIds = [pair.factoryCompanyId, pair.retailCompanyId];
  const request = validatePairRequest(pair, companyIds);
  for (const companyId of companyIds) {
    await assertTransactionCompanyScope(tx, companyId);
    const [member] = await tx
      .select({ role: userCompanyRoles.role, assignedLocationId: userCompanyRoles.assignedLocationId })
      .from(userCompanyRoles)
      .where(and(eq(userCompanyRoles.userId, request.userId), eq(userCompanyRoles.companyId, companyId)))
      .limit(1)
      .for("share");
    // No Developer privilege inferred from an untrusted company ID. Both
    // companies must have explicit membership before this helper can write.
    if (!member || !roleAllowed(member.role) || member.assignedLocationId !== null)
      throw new SackCompanyAccessError(
        "Administrative membership with unrestricted location access required in both companies"
      );
    if (!(await hasSackCompanyPermissionsTx(tx, companyId, member.role, required))) {
      throw new SackCompanyAccessError("The required sack permissions must be granted in both companies");
    }
  }
  return request;
}

export async function validateSackPairOwnershipTx(tx: DbTransaction, pair: FactoryRetailPair) {
  await assertTransactionCompanyScope(tx, pair.factoryCompanyId);
  const [factory] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, pair.factoryCompanyId), eq(companies.active, true)))
    .limit(1);
  if (!factory || !["factory", "factory_v2"].includes(factory.companyType) || factory.baseCurrency !== "USD") {
    throw new Error("Source must be an active USD Factory company");
  }
  const [customer] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.id, pair.customerId),
        eq(customers.companyId, pair.factoryCompanyId),
        eq(customers.active, true),
        isNull(customers.deletedAt)
      )
    )
    .limit(1);
  if (!customer) throw new Error("Factory customer is inactive or outside the source company");
  await assertTransactionCompanyScope(tx, pair.retailCompanyId);
  const [retail] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, pair.retailCompanyId), eq(companies.active, true)))
    .limit(1);
  if (!retail || retail.companyType !== "retail" || retail.baseCurrency !== "USD") {
    throw new Error("Destination must be an active USD Retail company");
  }
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.id, pair.supplierId),
        eq(companyScopedSuppliers.companyId, pair.retailCompanyId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .limit(1);
  if (!supplier) throw new Error("Retail supplier is inactive or outside the receiving company");
}

/** Explicit administrative mapping; never infer a supplier from a party name. */
export async function registerFactoryRetailSackPairTx(tx: DbTransaction, raw: unknown) {
  const pair = factoryRetailPairSchema.parse(raw);
  const request = await requireAuthorizedSackPairTx(tx, pair);
  await validateSackPairOwnershipTx(tx, pair);
  await assertTransactionCompanyScope(tx, pair.factoryCompanyId);
  const key = retailSackPairKey(pair.factoryCompanyId, pair.customerId);
  await tx
    .insert(retailStockOperations)
    .values({
      companyId: pair.factoryCompanyId,
      operationType: FACTORY_RETAIL_PAIR,
      idempotencyKey: key,
      referenceId: String(pair.customerId),
      createdBy: request.userId,
      metadata: { ...pair },
    })
    .onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] });
  const [saved] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, pair.factoryCompanyId), eq(retailStockOperations.idempotencyKey, key))
    )
    .limit(1)
    .for("update");
  if (!saved || saved.operationType !== FACTORY_RETAIL_PAIR)
    throw new Error("Factory customer mapping identity conflict");
  const existing = factoryRetailPairSchema.parse(saved.metadata);
  if (
    existing.retailCompanyId !== pair.retailCompanyId ||
    existing.supplierId !== pair.supplierId ||
    existing.factoryCompanyId !== pair.factoryCompanyId ||
    existing.customerId !== pair.customerId
  ) {
    throw new Error("Factory customer already mapped to a different Retail supplier/company");
  }
  await assertTransactionCompanyScope(tx, request.companyId);
  return { mappingId: saved.id, ...existing };
}

export async function loadFactoryRetailSackPairTx(tx: DbTransaction, pair: FactoryRetailPair) {
  await assertTransactionCompanyScope(tx, pair.factoryCompanyId);
  const [saved] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, pair.factoryCompanyId),
        eq(retailStockOperations.idempotencyKey, retailSackPairKey(pair.factoryCompanyId, pair.customerId)),
        eq(retailStockOperations.operationType, FACTORY_RETAIL_PAIR)
      )
    )
    .limit(1)
    .for("update");
  if (!saved) throw new Error("No approved Factory customer to Retail supplier mapping");
  const actual = factoryRetailPairSchema.parse(saved.metadata);
  if (
    actual.factoryCompanyId !== pair.factoryCompanyId ||
    actual.retailCompanyId !== pair.retailCompanyId ||
    actual.customerId !== pair.customerId ||
    actual.supplierId !== pair.supplierId
  ) {
    throw new Error("Approved Factory/Retail counterparty mapping does not match");
  }
  return saved.id;
}

export async function requireSackReceivingLocationTx(tx: DbTransaction, companyId: number, locationId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!location) throw new Error("Receiving location must belong to the active Retail company");
}
