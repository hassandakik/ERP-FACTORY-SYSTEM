import { AsyncLocalStorage } from "node:async_hooks";
import type { RequestHandler, Response } from "express";
import { auditLog } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { sha256Hex } from "../../../lib/sha256";
import { toInventoryDecimal } from "../../../lib/inventoryMath";
import type { InventoryBatch } from "../stock-batch/inventoryBatch";

type Scope = { company: number; user: string; digest: string; approval?: string };
const current = new AsyncLocalStorage<Scope>();

// Only interactive transfer routes participate. Replay and background jobs retain their existing policy.
export const transferConfirmation: RequestHandler = (req, _res, next) => {
  const company = Number(req.session.currentCompanyId);
  const user = String(req.session.userId ?? "");
  const digest = sha256Hex(JSON.stringify([req.sessionID, company, user, req.method, req.originalUrl, req.body]));
  current.run({ company, user, digest, approval: req.get("X-Transfer-Confirmation") }, () => next());
};

type Line = { sourceLocationId: number; stockItemId: number; quantity: string | number };
type Shortage = { source: number; item: number; available: string; required: string; closing: string };

class ConfirmationRequired extends Error {
  constructor(
    readonly token: string,
    readonly shortages: Shortage[]
  ) {
    super("Confirm negative source stock before posting this transfer.");
  }
}

export function replyToShortage(res: Response, error: unknown) {
  if (!(error instanceof ConfirmationRequired)) return false;
  res.status(409).json({
    code: "TRANSFER_CONFIRM_SHORTAGE",
    message: error.message,
    confirmation: error.token,
    shortages: error.shortages,
  });
  return true;
}

export async function checkSourceStock(
  tx: DbTransaction,
  companyId: number,
  transferId: number,
  destination: number,
  lines: Line[],
  batch: InventoryBatch
) {
  const scope = current.getStore();
  if (!scope || scope.company !== companyId || !scope.user) return false;
  const groups = new Map<string, { source: number; item: number; required: ReturnType<typeof toInventoryDecimal> }>();
  for (const line of lines) {
    const source = line.sourceLocationId,
      item = line.stockItemId;
    const key = source + ":" + item;
    const required = toInventoryDecimal(line.quantity).plus(groups.get(key)?.required ?? 0);
    groups.set(key, { source, item, required });
  }
  const shortages: Shortage[] = [];
  for (const { source, item, required } of groups.values()) {
    const available = toInventoryDecimal(batch.balance(source, item)?.quantity ?? "0");
    if (available.lt(required))
      shortages.push({
        source,
        item,
        available: available.toFixed(),
        required: required.toFixed(),
        closing: available.minus(required).toFixed(),
      });
  }
  if (!shortages.length) return false;
  // Newly allocated transfer IDs can change after rollback. Existing IDs are bound by URL or body.
  const token = sha256Hex(JSON.stringify([scope.digest, destination, [...groups.values()], shortages]));
  if (scope.approval !== token) throw new ConfirmationRequired(token, shortages);
  await tx.insert(auditLog).values({
    companyId,
    userId: scope.user,
    username: scope.user,
    action: "approve-source-shortage",
    tableName: "stock_transfer_vouchers",
    recordId: transferId,
    recordIdentifier: String(transferId),
    changes: { sourceApproval: { old: null, new: { destination, shortages, requestDigest: scope.digest } } },
  });
  return true;
}
