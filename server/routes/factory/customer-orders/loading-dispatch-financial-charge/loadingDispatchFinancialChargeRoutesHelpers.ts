// Extracted from ./loadingDispatchFinancialChargeRoutes.ts
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { type DbTransaction } from "../../../../db";
import { getFactoryAccessState } from "../../../../lib/factoryAccessControl";
import { parseId } from "../../../../lib/parseId";
import { resultRows } from "../../../../lib/queryResult";
import { ledgerPostingLeafCondition } from "../../../../services/accounting/postableLedgerAccountPolicy";
import { logger } from "../../../../lib/logger";
import { DispatchFinancialSourceError } from "../../../../services/factory/dispatchTripFinancialSource";
import {
  TripChargeValidationError,
  type TripChargeRow,
  type TripChargeKind,
  type ErpChargeType,
} from "../loadingDispatchFinancialChargeModel";
import { knownError, knownErrorReply } from "../../../../lib/knownErrorReply";
import { sendHttpError } from "../../../../lib/httpHandlers";

class FinancialChargeHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function fail(status: number, code: string, message: string): never {
  throw new FinancialChargeHttpError(status, code, message);
}

export function safeId(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) fail(400, "INVALID_ID", "Invalid record identifier");
  return n;
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0)
    fail(409, "INVALID_STORED_ID", "A financial record has an invalid account or row ID");
  return n;
}

export function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

interface Scope {
  companyId: number;
  orderId: number;
  dispatchId: number;
  userId: string;
  username: string;
  role: string;
}

export async function requestScope(req: Request): Promise<Scope> {
  const state = await getFactoryAccessState(req);
  if (!state?.hasFactoryAccess) fail(403, "FACTORY_ACCESS_REQUIRED", "Factory access required");
  const orderId = parseId(req.params.id);
  const dispatchId = parseId(req.params.dispatchId);
  if (orderId === null || dispatchId === null) fail(400, "INVALID_ID", "Invalid order or dispatch");
  const role = state.role.trim().toLowerCase();
  if (!["admin", "owner", "developer"].includes(role)) {
    fail(403, "FINANCIAL_ACCESS_REQUIRED", "Trip financial charges are available to Admin, Owner and Developer");
  }
  return {
    companyId: state.companyId,
    orderId,
    dispatchId,
    role,
    userId: state.userId,
    username: text(req.session.username || state.userId),
  };
}

interface FinancialRow {
  id: number;
  status: string;
  postingRevision: number;
  currency: string;
}

export async function loadFinancial(tx: DbTransaction, scope: Scope, lock = false): Promise<FinancialRow | null> {
  const records = resultRows(
    await tx.execute(sql`
    SELECT id, status, posting_revision AS "postingRevision", currency
      FROM factory_dispatch_trip_financials
     WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
       AND dispatch_id = ${scope.dispatchId}
     ${lock ? sql`FOR UPDATE` : sql``}
  `)
  );
  const row = records[0];
  return row
    ? {
        id: safeId(row.id),
        status: text(row.status),
        postingRevision: Number(row.postingRevision),
        currency: text(row.currency),
      }
    : null;
}

export function relevantRevision(financial: FinancialRow | null): number {
  return financial && ["POSTED", "CONSOLIDATED"].includes(financial.status)
    ? financial.postingRevision
    : (financial?.postingRevision ?? 0) + 1;
}

export async function loadCharges(
  tx: DbTransaction,
  scope: Scope,
  financial: FinancialRow | null
): Promise<TripChargeRow[]> {
  if (!financial) return [];
  const revision = relevantRevision(financial);
  const rows = resultRows(
    await tx.execute(sql`
    SELECT id, name, kind, amount::text, currency,
           ledger_account_id AS "ledgerAccountId",
           offset_ledger_account_id AS "offsetLedgerAccountId",
           erp_charge_type AS "erpChargeType", notes, revision,
           locked_at AS "lockedAt", updated_at AS "updatedAt"
      FROM factory_dispatch_trip_charges
     WHERE financial_id = ${financial.id} AND company_id = ${scope.companyId}
       AND order_id = ${scope.orderId} AND dispatch_id = ${scope.dispatchId}
       AND revision = ${revision}
     ORDER BY id
  `)
  );
  return rows.map((row) => ({
    id: safeId(row.id),
    name: text(row.name),
    kind: text(row.kind) as TripChargeKind,
    amount: text(row.amount),
    currency: text(row.currency),
    ledgerAccountId: safeId(row.ledgerAccountId),
    offsetLedgerAccountId: numberOrNull(row.offsetLedgerAccountId),
    erpChargeType: (row.erpChargeType || null) as ErpChargeType,
    notes: row.notes == null ? null : text(row.notes),
    revision: Number(row.revision),
    lockedAt: row.lockedAt == null ? null : text(row.lockedAt),
    updatedAt: row.updatedAt == null ? null : text(row.updatedAt),
  }));
}

export interface Account {
  id: number;
  code: string;
  name: string;
  accountType: string;
}

export async function loadAccounts(tx: DbTransaction, companyId: number): Promise<Account[]> {
  const rows = resultRows(
    await tx.execute(sql`
    SELECT id, code, name, account_type AS "accountType"
      FROM ledger_accounts
     WHERE company_id = ${companyId} AND active = TRUE
       AND deleted_at IS NULL AND is_hidden = FALSE
       AND ${ledgerPostingLeafCondition(companyId)}
     ORDER BY code, name, id
  `)
  );
  return rows.map((a) => ({
    id: safeId(a.id),
    code: text(a.code),
    name: text(a.name),
    accountType: text(a.accountType),
  }));
}

export async function orderAndTripLock(tx: DbTransaction, scope: Scope): Promise<void> {
  const orders = resultRows(
    await tx.execute(sql`
    SELECT id, status, deleted_at AS "deletedAt"
      FROM customer_orders
     WHERE company_id = ${scope.companyId} AND id = ${scope.orderId}
     FOR UPDATE
  `)
  );
  if (
    !orders[0] ||
    orders[0].deletedAt ||
    !["LOADING", "PENDING_VERIFICATION", "VERIFIED"].includes(text(orders[0].status))
  ) {
    fail(409, "ORDER_NOT_ACTIVE", "Pending Loading must remain active to edit trip charges");
  }
  const trips = resultRows(
    await tx.execute(sql`
    SELECT id, status FROM factory_loading_dispatches
     WHERE company_id = ${scope.companyId} AND order_id = ${scope.orderId}
       AND id = ${scope.dispatchId} FOR UPDATE
  `)
  );
  if (!trips[0]) fail(404, "DISPATCH_NOT_FOUND", "Trip not found in this Factory loading");
  if (trips[0].status !== "CLOSED")
    fail(409, "DISPATCH_NOT_CLOSED", "End Dispatch before editing its financial charges");
}

export async function editableFinancial(tx: DbTransaction, scope: Scope): Promise<FinancialRow | null> {
  const row = await loadFinancial(tx, scope, true);
  if (row && !["DRAFT", "REVERSED"].includes(row.status)) {
    fail(
      409,
      "FINANCIAL_LOCKED",
      "This trip is financially posted. Use the approved reversal workflow before changing charges"
    );
  }
  if (row && row.currency !== "USD") {
    fail(
      409,
      "CURRENCY_UNSUPPORTED",
      "Phase 3 only permits USD charge drafts until exchange-rate posting is implemented"
    );
  }
  return row;
}

export async function logChange(
  tx: DbTransaction,
  scope: Scope,
  financialId: number,
  eventType: string,
  data: Record<string, unknown>
) {
  await tx.execute(sql`
    INSERT INTO factory_dispatch_financial_events (
      company_id, order_id, dispatch_id, financial_id,
      event_type, details, actor_user_id, actor_username
    ) VALUES (
      ${scope.companyId}, ${scope.orderId}, ${scope.dispatchId}, ${financialId},
      ${eventType}, ${JSON.stringify(data)}::jsonb, ${scope.userId}, ${scope.username}
    )
  `);
}

const replyToKnownError = knownErrorReply([
  knownError(FinancialChargeHttpError),
  knownError(TripChargeValidationError, { status: 400, code: "INVALID_TRIP_CHARGE" }),
  knownError(DispatchFinancialSourceError, { status: 409 }),
]);

export function sendFailure(res: Response, error: unknown) {
  if (replyToKnownError(res, error)) return;
  if ((error as { code?: string } | null)?.code === "42P01") {
    return res.status(503).json({
      code: "TRIP_FINANCIAL_SCHEMA_PENDING",
      message:
        "Trip financial tables are not installed yet. Apply the final TablePlus SQL package before using charges.",
    });
  }
  logger.error("Factory trip financial charge request failed", { error });
  return sendHttpError(res, error, {
    code: "TRIP_CHARGE_ERROR",
    message: "Unable to process Factory trip financial charges",
  });
}
