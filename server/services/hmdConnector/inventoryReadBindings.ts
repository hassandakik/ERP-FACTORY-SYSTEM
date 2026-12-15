import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, desc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccessModule, canSeeSensitiveField } from "../../lib/permissionHelpers";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import {
  companies,
  containerOffloads,
  containers,
  inventory,
  locations,
  roleFeaturePermissions,
  stockItems,
  userCompanyRoles,
  userFeatureOverrides,
  users,
} from "@shared/schema";

const SYSTEM_ROLES = new Set(["Admin", "Developer"]);
const NON_ERP_READ_ROLES = new Set(["POS", "Create Only"]);

type ConnectorActor = { employeeId: string };
type StockReadRequest = { stockItemId: number; locationId: number };
type OffloadChargesReadRequest = { containerId: number };

function asClient(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

function asTransaction(context: unknown): DbTransaction {
  return drizzle(asClient(context)) as unknown as DbTransaction;
}

function revision(value: unknown): string {
  return `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

function quantity(value: string): string {
  return new Decimal(value).toDecimalPlaces(3).toFixed(3);
}

function money(value: string): string {
  return new Decimal(value).toDecimalPlaces(2).toFixed(2);
}

async function readPermissionSnapshot(
  context: unknown,
  actor: ConnectorActor,
  companyId: number
): Promise<{ allowed: boolean; canReadValue: boolean }> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) {
    return { allowed: false, canReadValue: false };
  }
  const tx = asTransaction(context);
  const [membership] = await tx
    .select({ active: users.active, role: userCompanyRoles.role, posViewOnly: userCompanyRoles.posViewOnly })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, actor.employeeId)))
    .for("share")
    .limit(1);
  if (!membership?.active || membership.posViewOnly || NON_ERP_READ_ROLES.has(membership.role)) {
    return { allowed: false, canReadValue: false };
  }
  if (SYSTEM_ROLES.has(membership.role)) return { allowed: true, canReadValue: true };

  const permissionRows = await tx
    .select({
      role: roleFeaturePermissions.role,
      featureKey: roleFeaturePermissions.featureKey,
      enabled: roleFeaturePermissions.enabled,
    })
    .from(roleFeaturePermissions)
    .where(and(eq(roleFeaturePermissions.companyId, companyId), eq(roleFeaturePermissions.role, membership.role)))
    .for("share");
  const overrides = isUserOverrideEligibleRole(membership.role)
    ? await tx
        .select({ featureKey: userFeatureOverrides.featureKey, enabled: userFeatureOverrides.enabled })
        .from(userFeatureOverrides)
        .where(and(eq(userFeatureOverrides.companyId, companyId), eq(userFeatureOverrides.userId, actor.employeeId)))
        .for("share")
    : [];
  const permissionMap = applyUserFeatureOverrides(
    buildPermissionMap(permissionRows, membership.role),
    membership.role,
    overrides
  );
  return {
    allowed: canAccessModule(membership.role, "mod_inventory", permissionMap),
    canReadValue: canSeeSensitiveField(membership.role, "fld_total_value", permissionMap),
  };
}

async function stockOutput(context: unknown, actor: ConnectorActor, companyId: number, request: StockReadRequest) {
  const permission = await readPermissionSnapshot(context, actor, companyId);
  if (!permission.allowed) throw new Error("HMD inventory access revoked");
  const tx = asTransaction(context);
  const [row] = await tx
    .select({
      quantity: inventory.quantity,
      totalValue: inventory.totalValue,
      lastUpdated: inventory.lastUpdated,
    })
    .from(inventory)
    .innerJoin(
      stockItems,
      and(eq(stockItems.id, inventory.stockItemId), eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt))
    )
    .innerJoin(
      locations,
      and(eq(locations.id, inventory.locationId), eq(locations.companyId, companyId), isNull(locations.deletedAt))
    )
    .where(
      and(
        eq(inventory.companyId, companyId),
        eq(inventory.stockItemId, request.stockItemId),
        eq(inventory.locationId, request.locationId)
      )
    )
    .limit(1);
  if (!row) throw new Error("HMD inventory record unavailable");
  const output: Record<string, unknown> = {
    companyId,
    stockItemId: request.stockItemId,
    locationId: request.locationId,
    revision: revision({
      companyId,
      stockItemId: request.stockItemId,
      locationId: request.locationId,
      quantity: quantity(row.quantity),
      value: money(row.totalValue),
      lastUpdated: row.lastUpdated.toISOString(),
    }),
    quantity: quantity(row.quantity),
  };
  if (permission.canReadValue) output.value = money(row.totalValue);
  return output;
}

async function offloadChargesOutput(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: OffloadChargesReadRequest
) {
  const permission = await readPermissionSnapshot(context, actor, companyId);
  if (!permission.allowed) throw new Error("HMD container access revoked");
  const tx = asTransaction(context);
  const rows = await tx
    .select({
      id: containerOffloads.id,
      duties: containerOffloads.duties,
      transportFees: containerOffloads.transportFees,
      officeCharges: containerOffloads.officeCharges,
      transferCharges: containerOffloads.transferCharges,
      totalCharges: containerOffloads.totalCharges,
      offloadedAt: containerOffloads.offloadedAt,
      baseCurrency: companies.baseCurrency,
    })
    .from(containerOffloads)
    .innerJoin(containers, and(eq(containers.id, containerOffloads.containerId), eq(containers.companyId, companyId)))
    .innerJoin(companies, and(eq(companies.id, companyId), eq(companies.baseCurrency, "USD")))
    .innerJoin(
      locations,
      and(
        eq(locations.id, containerOffloads.locationId),
        eq(locations.companyId, companyId),
        isNull(locations.deletedAt)
      )
    )
    .where(and(eq(containerOffloads.containerId, request.containerId), eq(containerOffloads.optional, false)))
    .orderBy(desc(containerOffloads.id))
    .limit(2);
  if (rows.length !== 1 || rows[0].baseCurrency !== "USD") {
    throw new Error("HMD ordinary USD offload unavailable");
  }
  const row = rows[0];
  const amounts = {
    duties: money(row.duties),
    transportFees: money(row.transportFees),
    officeCharges: money(row.officeCharges),
    transferCharges: money(row.transferCharges),
    totalCharges: money(row.totalCharges),
  };
  return {
    companyId,
    containerId: request.containerId,
    revision: revision({
      companyId,
      containerId: request.containerId,
      offloadId: row.id,
      ...amounts,
      offloadedAt: row.offloadedAt.toISOString(),
    }),
    currency: "USD",
    ...amounts,
  };
}

export function createHmdInventoryReadBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    Object.freeze({
      key: "stock_read",
      reviewId: `erp-inventory-stock-read-${input.erpCommit.slice(0, 12)}`,
      authorize: async (context: unknown, actor: ConnectorActor, companyId: number) =>
        (await readPermissionSnapshot(context, actor, companyId)).allowed,
      read: (context: unknown, actor: ConnectorActor, companyId: number, request: StockReadRequest) =>
        stockOutput(context, actor, companyId, request),
    }),
    Object.freeze({
      key: "offload_charges_read",
      reviewId: `erp-container-offload-charges-read-${input.erpCommit.slice(0, 12)}`,
      authorize: async (context: unknown, actor: ConnectorActor, companyId: number) =>
        (await readPermissionSnapshot(context, actor, companyId)).allowed,
      read: (context: unknown, actor: ConnectorActor, companyId: number, request: OffloadChargesReadRequest) =>
        offloadChargesOutput(context, actor, companyId, request),
    }),
  ];
}
