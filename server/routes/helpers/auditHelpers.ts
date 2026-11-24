import { db, type DatabaseOrTransaction } from "../../db";
import { logger } from "../../lib/logger";
import { auditLog } from "@shared/schema";
import { currentAuditActor } from "../../services/audit/auditActorContext";
import { parseMoneyInput, toMoney } from "../../lib/money";
import {
  resolveVoucherEntryPartyNames,
  voucherEntryAccountLabel,
  type VoucherEntryParties,
} from "./voucherEntryPartyNames";

// ─── Audit log ────────────────────────────────────────────────────────────────
export type AuditAction =
  | "create"
  | "update"
  | "delete"
  | "restore"
  | "reverse"
  | "void"
  | "return"
  | "recalculate"
  | "repair"
  | "import"
  | "export"
  | "send_whatsapp"
  | "send_email"
  | "approve"
  | "cancel"
  | "offload"
  | "transfer"
  | "adjust"
  | "login"
  | "permission_change"
  | "settings_change";

function normalizeAuditAction(params: {
  action: AuditAction;
  tableName: string;
  changes?: Record<string, { old?: AuditChangeValue; new?: AuditChangeValue }> | null;
}): AuditAction {
  if (params.action !== "update" || params.tableName !== "factory_customer_orders") {
    return params.action;
  }

  const statusChange = params.changes?.status;
  const oldStatus = String(statusChange?.old ?? "").toUpperCase();
  const newStatus = String(statusChange?.new ?? "").toUpperCase();

  if (newStatus === "CANCELLED") return "cancel";
  if (oldStatus === "CANCELLED" && newStatus === "LOADING") return "restore";

  return params.action;
}

export async function logAudit(
  params: {
    userId: string;
    username: string;
    companyId?: number | null;
    action: AuditAction;
    tableName: string;
    recordId?: number | null;
    recordIdentifier?: string | null;
    changes?: Record<string, { old?: AuditChangeValue; new?: AuditChangeValue }> | null;
  },
  // Optional transaction/connection handle. Pass the same `tx` used for the
  // financial write so the audit INSERT is atomic with it — if the audit
  // insert fails, the whole transaction (including the financial write)
  // rolls back instead of silently losing the audit trail. Defaults to the
  // pool-level `db` for existing non-transactional callers.
  dbConn: { insert: typeof db.insert } = db
) {
  try {
    // Phase 21 (A), AT4: an empty or "unknown" actor is the request's actor when known.
    const actorMissing = !String(params.userId ?? "").trim() || params.userId === "unknown";
    const actor = actorMissing ? currentAuditActor({ userId: "unknown", username: "unknown" }) : null;
    await dbConn.insert(auditLog).values({
      userId: actor?.userId ?? params.userId,
      username: actor?.username ?? params.username,
      companyId: params.companyId,
      action: normalizeAuditAction(params),
      tableName: params.tableName,
      recordId: params.recordId,
      recordIdentifier: params.recordIdentifier,
      changes: params.changes,
    });
  } catch (error) {
    logger.error("Error logging audit:", { error: error });
    throw error;
  }
}

// ─── Voucher audit helpers ─────────────────────────────────────────────────────

type EntrySnap = { account: string; debit: string; credit: string; narration?: string };
/**
 * A recorded before/after value. Audit entries carry whatever the changed
 * column held, so the value is only ever serialised, never inspected.
 */
type AuditChangeValue = unknown;
/**
 * Entries as recorded on an audit row: either the resolved snapshot or the raw
 * voucher-entry rows a caller already has. Both are only compared and stored.
 */
type RecordedEntries = readonly (EntrySnap | Record<string, unknown>)[];
type VoucherSnap = {
  voucherType?: string | null;
  voucherDate?: string | null;
  totalAmount?: string | null;
  description?: string | null;
  locationName?: string | null;
  locationId?: number | null;
  optional?: boolean | null;
};

export async function snapshotVoucherEntries(
  entries: Array<
    VoucherEntryParties & {
      debitAmount?: string | null;
      creditAmount?: string | null;
      narration?: string | null;
    }
  >,
  // Wave 12: an audit written in a transaction resolves names on that transaction.
  reader: DatabaseOrTransaction = db
): Promise<EntrySnap[]> {
  const names = await resolveVoucherEntryPartyNames(entries, reader);

  return entries.map((e) => {
    const account = voucherEntryAccountLabel(e, names);
    const snap: EntrySnap = { account, debit: e.debitAmount || "0", credit: e.creditAmount || "0" };
    if (e.narration) snap.narration = e.narration;
    return snap;
  });
}

export function buildVoucherChangesForCreate(
  v: VoucherSnap,
  entries: RecordedEntries
): Record<string, { new: AuditChangeValue }> {
  const c: Record<string, { new: AuditChangeValue }> = {};
  if (v.voucherType) c.voucherType = { new: v.voucherType };
  if (v.voucherDate) c.date = { new: v.voucherDate };
  if (v.totalAmount) c.amount = { new: v.totalAmount };
  if (v.description) c.description = { new: v.description };
  if (v.locationName || v.locationId) c.location = { new: v.locationName ?? `Location #${v.locationId}` };
  if (entries.length > 0) c.entries = { new: entries };
  return c;
}

export function buildVoucherChangesForDelete(
  v: VoucherSnap,
  entries: RecordedEntries
): Record<string, { old: AuditChangeValue }> {
  const c: Record<string, { old: AuditChangeValue }> = {};
  if (v.voucherType) c.voucherType = { old: v.voucherType };
  if (v.voucherDate) c.date = { old: v.voucherDate };
  if (v.totalAmount) c.amount = { old: v.totalAmount };
  if (v.description) c.description = { old: v.description };
  if (v.locationName || v.locationId) c.location = { old: v.locationName ?? `Location #${v.locationId}` };
  if (entries.length > 0) c.entries = { old: entries };
  return c;
}

function descriptionText(v: VoucherSnap): string {
  return v.description ?? "";
}

// Location shown in an update diff: its name, else its id, else null.
function updatedLocationLabel(v: VoucherSnap): string | null {
  return v.locationName ?? (v.locationId ? `Location #${v.locationId}` : null);
}

export function buildVoucherChangesForUpdate(
  oldV: VoucherSnap,
  newV: VoucherSnap,
  oldEntries: RecordedEntries,
  newEntries: RecordedEntries
): Record<string, { old?: AuditChangeValue; new?: AuditChangeValue }> {
  const c: Record<string, { old?: AuditChangeValue; new?: AuditChangeValue }> = {};
  if (oldV.voucherType !== newV.voucherType) c.voucherType = { old: oldV.voucherType, new: newV.voucherType };
  if (oldV.voucherDate !== newV.voucherDate) c.date = { old: oldV.voucherDate, new: newV.voucherDate };
  if (toMoney(oldV.totalAmount).toNumber() !== toMoney(newV.totalAmount).toNumber())
    c.amount = { old: oldV.totalAmount, new: newV.totalAmount };
  if (descriptionText(oldV) !== descriptionText(newV))
    c.description = { old: descriptionText(oldV), new: descriptionText(newV) };
  if (oldV.locationId !== newV.locationId)
    c.location = {
      old: updatedLocationLabel(oldV),
      new: updatedLocationLabel(newV),
    };
  if (oldV.optional !== newV.optional) c.optional = { old: oldV.optional, new: newV.optional };
  if (JSON.stringify(oldEntries) !== JSON.stringify(newEntries)) c.entries = { old: oldEntries, new: newEntries };
  return c;
}

// ─── Item-level diff builder ───────────────────────────────────────────────────
type AuditItem = {
  stockItemId?: number | null;
  itemName?: string | null;
  quantity?: string | number | null;
  rate?: string | number | null;
  totalAmount?: string | number | null;
  lineTotal?: string | number | null;
  totalValue?: string | number | null;
};

// Item names by id: a caller-supplied hint wins, then a cached lookup.
function createItemNameResolver(resolveNameFn?: (id: number) => Promise<string>) {
  const nameCache = new Map<number, string>();
  return async function getName(id: number | null | undefined, hint?: string | null): Promise<string> {
    if (hint) return hint;
    if (!id) return "Unknown Item";
    if (nameCache.has(id)) return nameCache.get(id)!;
    const name = resolveNameFn ? await resolveNameFn(id) : `Item #${id}`;
    nameCache.set(id, name);
    return name;
  };
}

function itemsByStockItemId(items: AuditItem[]): Map<number, AuditItem> {
  const byId = new Map<number, AuditItem>();
  for (const item of items) {
    if (item.stockItemId != null) byId.set(item.stockItemId, item);
  }
  return byId;
}

function itemLineFigures(item: AuditItem) {
  const qty = String(item.quantity ?? "");
  const rate = String(item.rate ?? "");
  const total = String(item.totalAmount ?? item.lineTotal ?? item.totalValue ?? "");
  return { qty, rate, total };
}

function itemFigure(value: string | number | null | undefined): number {
  return parseMoneyInput(String(value ?? 0))?.toNumber() ?? NaN;
}

function figureChanged(newValue: number, oldValue: number): boolean {
  return !isNaN(newValue) && !isNaN(oldValue) && Math.abs(newValue - oldValue) > 0.0001;
}

// Quantity and unit-price changes between two versions of the same item line.
function itemFieldChanges(oldItem: AuditItem, newItem: AuditItem): string[] {
  const fieldChanges: string[] = [];
  const qn = itemFigure(newItem.quantity);
  const qo = itemFigure(oldItem.quantity);
  if (figureChanged(qn, qo)) {
    fieldChanges.push(`quantity from ${qo} to ${qn}`);
  }
  const rn = itemFigure(newItem.rate);
  const ro = itemFigure(oldItem.rate);
  if (figureChanged(rn, ro)) {
    fieldChanges.push(`unit price from ${ro} to ${rn}`);
  }
  return fieldChanges;
}

export async function buildItemLevelChanges(
  oldItems: AuditItem[],
  newItems: AuditItem[],
  resolveNameFn?: (id: number) => Promise<string>
): Promise<Record<string, { old?: string; new?: string }>> {
  const getName = createItemNameResolver(resolveNameFn);
  const oldMap = itemsByStockItemId(oldItems);
  const newMap = itemsByStockItemId(newItems);

  const changes: Record<string, { old?: string; new?: string }> = {};
  let idx = 0;

  for (const [id, item] of newMap) {
    if (!oldMap.has(id)) {
      const name = await getName(id, item.itemName);
      const { qty, rate, total } = itemLineFigures(item);
      changes[`item_added_${++idx}`] = {
        new: `Added ${name}, quantity ${qty}, unit price ${rate}, total ${total}`,
      };
    }
  }

  for (const [id, item] of oldMap) {
    if (!newMap.has(id)) {
      const name = await getName(id, item.itemName);
      const { qty, rate, total } = itemLineFigures(item);
      changes[`item_removed_${++idx}`] = {
        old: `Removed ${name}, quantity ${qty}, rate ${rate}, total ${total}`,
      };
    }
  }

  for (const [id, newItem] of newMap) {
    const oldItem = oldMap.get(id);
    if (!oldItem) continue;
    const name = await getName(id, newItem.itemName ?? oldItem.itemName);
    const fieldChanges = itemFieldChanges(oldItem, newItem);
    if (fieldChanges.length) {
      changes[`item_changed_${++idx}`] = {
        new: `${name}: ${fieldChanges.join("; ")}`,
      };
    }
  }

  return changes;
}
