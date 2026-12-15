import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import {
  ContainerOffloadLifecycleError,
  type ContainerOffloadLifecycleInput,
} from "../containers/offload-lifecycle/types";
import { inventory } from "@shared/schema";

const SYSTEM_WRITE_ROLES = new Set(["Admin", "Developer"]);

export type ConnectorActor = { employeeId: string };
type AdditionalCharge = { description: string; amount: string; accountId: number };
export type OffloadRequest = {
  containerId: number;
  locationId: number;
  businessDate: string;
  currency: "USD";
  duties: string;
  dutiesAccountId?: number;
  transportFees: string;
  transportAccountId?: number;
  officeCharges: string;
  officeChargesAccountId?: number;
  officeCashAccountId?: number;
  transferCharges: string;
  additionalCharges: AdditionalCharge[];
  reason: string;
};
export type OffloadReverseRequest = { containerId: number; offloadId: number; businessDate: string; reason: string };
export type StockEffect = {
  stockItemId: number;
  locationId: number;
  beforeQuantity: string;
  afterQuantity: string;
  beforeValue: string;
  afterValue: string;
};

export function asClient(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

export function asTransaction(context: unknown): DbTransaction {
  return drizzle(asClient(context)) as unknown as DbTransaction;
}

export function revision(value: unknown): string {
  return `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export function balance(row: { quantity: string; totalValue: string } | undefined) {
  return { quantity: new Decimal(row?.quantity ?? 0), value: toMoney(row?.totalValue ?? 0) };
}

export function sameEffect(left: unknown, right: unknown): boolean {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, stable(child)])
      );
    }
    return value;
  };
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

export async function authorizeMutation(context: unknown, actor: ConnectorActor, companyId: number): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const result = await asClient(context).query<{ active: boolean; role: string; pos_view_only: boolean | null }>(
    `SELECT u.active,r.role,r.pos_view_only
       FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$2
      WHERE u.id=$1 ORDER BY r.id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  const row = result.rows[0];
  return row?.active === true && row.pos_view_only !== true && SYSTEM_WRITE_ROLES.has(row.role);
}

export function canonicalInput(
  companyId: number,
  request: OffloadRequest
): ContainerOffloadLifecycleInput & { actorRole: string } {
  return {
    companyId,
    containerId: request.containerId,
    mode: "create-or-replace",
    locationId: request.locationId,
    offloadDate: request.businessDate,
    duties: request.duties,
    dutiesAccountId: request.dutiesAccountId ?? null,
    officeCharges: request.officeCharges,
    officeChargesAccountId: request.officeChargesAccountId ?? null,
    officeChargesCashAccountId: request.officeCashAccountId ?? null,
    transferCharges: request.transferCharges,
    transportFees: request.transportFees,
    transportAccountId: request.transportAccountId ?? null,
    additionalCharges: request.additionalCharges.map((charge) => ({
      description: charge.description,
      amount: Number(charge.amount),
      ledgerAccountId: charge.accountId,
    })),
    inventoryCostCorrections: [],
    agentChargeLines: [],
    actorRole: "Admin",
  };
}

export function blockedCode(error: unknown) {
  if (!(error instanceof ContainerOffloadLifecycleError)) throw error;
  if (error.code === "CONTAINER_OFFLOAD_LOCATION_INVALID") return "invalid_location" as const;
  if (error.code === "CONTAINER_NOT_FOUND") return "invalid_state" as const;
  if (error.code?.includes("ACCOUNT")) return "invalid_account" as const;
  if (error.code?.includes("CURRENCY") || error.code?.includes("CUTOVER")) return "invalid_period" as const;
  return "unsupported_workflow" as const;
}

export async function assertStockReadback(tx: DbTransaction, companyId: number, expectedRows: StockEffect[]) {
  for (const expected of expectedRows) {
    const [row] = await tx
      .select({ quantity: inventory.quantity, totalValue: inventory.totalValue })
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, companyId),
          eq(inventory.locationId, expected.locationId),
          eq(inventory.stockItemId, expected.stockItemId)
        )
      )
      .limit(1);
    if (
      !row ||
      new Decimal(row.quantity).toFixed(3) !== expected.afterQuantity ||
      toMoney(row.totalValue).toFixed(2) !== expected.afterValue
    ) {
      throw new Error("HMD container offload stock read-back mismatch");
    }
  }
}
