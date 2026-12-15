import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import { money, toDecimal } from "../../inventoryHelperCreateNegativeLayer";

const SYSTEM_WRITE_ROLES = new Set(["Admin", "Developer"]);

export type ConnectorActor = { employeeId: string };
export type TransferRequest = {
  sourceLocationId: number;
  destinationLocationId: number;
  businessDate: string;
  items: Array<{ stockItemId: number; quantity: string }>;
  reason: string;
};
export type TransferReverseRequest = { voucherId: number; businessDate: string; reason: string };
export type StockAdjustRequest = {
  stockItemId: number;
  locationId: number;
  direction: "add" | "subtract";
  quantity: string;
  businessDate: string;
  reason: string;
};
export type AdjustmentReverseRequest = { voucherId: number; businessDate: string; reason: string };
export type BalanceEffect = {
  stockItemId: number;
  locationId: number;
  beforeQuantity: string;
  afterQuantity: string;
  beforeValue: string;
  afterValue: string;
};

export function asTransaction(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return drizzle(context as PoolClient) as unknown as DbTransaction;
}

export function revision(value: unknown): string {
  return `hmd-${createHash("sha256").update(JSON.stringify(value)).digest("hex")}`;
}

export function balance(row: { quantity: string; averageRate: string; totalValue: string } | undefined) {
  return {
    quantity: toDecimal(row?.quantity ?? "0"),
    rate: toDecimal(row?.averageRate ?? "0"),
    value: money(toDecimal(row?.totalValue ?? "0")),
  };
}

export function effectRow(
  stockItemId: number,
  locationId: number,
  before: ReturnType<typeof balance>,
  after: { newQty: Decimal; newValue: Decimal }
): BalanceEffect {
  return {
    stockItemId,
    locationId,
    beforeQuantity: before.quantity.toFixed(3),
    afterQuantity: after.newQty.toFixed(3),
    beforeValue: before.value.toFixed(2),
    afterValue: money(after.newValue).toFixed(2),
  };
}

export async function authorizeMutation(context: unknown, actor: ConnectorActor, companyId: number): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const client = context as PoolClient;
  const result = await client.query<{ active: boolean; role: string; pos_view_only: boolean | null }>(
    `SELECT u.active,r.role,r.pos_view_only
       FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$2
      WHERE u.id=$1 ORDER BY r.id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  const row = result.rows[0];
  // Initial canonical mutation binding is deliberately narrower than browser
  // routes: only current system writers are eligible, never POS/read-only roles.
  return row?.active === true && row.pos_view_only !== true && SYSTEM_WRITE_ROLES.has(row.role);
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
