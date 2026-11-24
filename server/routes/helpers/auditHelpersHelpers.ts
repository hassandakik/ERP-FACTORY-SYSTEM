// Extracted from ./auditHelpers.ts

import { parseMoneyInput, toMoney } from "../../lib/money";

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

export function normalizeAuditAction(params: {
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

// ─── Voucher audit helpers ─────────────────────────────────────────────────────

export type EntrySnap = { account: string; debit: string; credit: string; narration?: string };
/**
 * A recorded before/after value. Audit entries carry whatever the changed
 * column held, so the value is only ever serialised, never inspected.
 */
export type AuditChangeValue = unknown;
/**
 * Entries as recorded on an audit row: either the resolved snapshot or the raw
 * voucher-entry rows a caller already has. Both are only compared and stored.
 */
export type RecordedEntries = readonly (EntrySnap | Record<string, unknown>)[];
export type VoucherSnap = {
  voucherType?: string | null;
  voucherDate?: string | null;
  totalAmount?: string | null;
  description?: string | null;
  locationName?: string | null;
  locationId?: number | null;
  optional?: boolean | null;
};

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
  if ((oldV.description ?? "") !== (newV.description ?? ""))
    c.description = { old: oldV.description ?? "", new: newV.description ?? "" };
  if (oldV.locationId !== newV.locationId)
    c.location = {
      old: oldV.locationName ?? (oldV.locationId ? `Location #${oldV.locationId}` : null),
      new: newV.locationName ?? (newV.locationId ? `Location #${newV.locationId}` : null),
    };
  if (oldV.optional !== newV.optional) c.optional = { old: oldV.optional, new: newV.optional };
  if (JSON.stringify(oldEntries) !== JSON.stringify(newEntries)) c.entries = { old: oldEntries, new: newEntries };
  return c;
}

// ─── Item-level diff builder ───────────────────────────────────────────────────
export async function buildItemLevelChanges(
  oldItems: Array<{
    stockItemId?: number | null;
    itemName?: string | null;
    quantity?: string | number | null;
    rate?: string | number | null;
    totalAmount?: string | number | null;
    lineTotal?: string | number | null;
    totalValue?: string | number | null;
  }>,
  newItems: Array<{
    stockItemId?: number | null;
    itemName?: string | null;
    quantity?: string | number | null;
    rate?: string | number | null;
    totalAmount?: string | number | null;
    lineTotal?: string | number | null;
    totalValue?: string | number | null;
  }>,
  resolveNameFn?: (id: number) => Promise<string>
): Promise<Record<string, { old?: string; new?: string }>> {
  const nameCache = new Map<number, string>();
  async function getName(id: number | null | undefined, hint?: string | null): Promise<string> {
    if (hint) return hint;
    if (!id) return "Unknown Item";
    if (nameCache.has(id)) return nameCache.get(id)!;
    const name = resolveNameFn ? await resolveNameFn(id) : `Item #${id}`;
    nameCache.set(id, name);
    return name;
  }

  const oldMap = new Map<number, (typeof oldItems)[0]>();
  for (const item of oldItems) {
    if (item.stockItemId != null) oldMap.set(item.stockItemId, item);
  }
  const newMap = new Map<number, (typeof newItems)[0]>();
  for (const item of newItems) {
    if (item.stockItemId != null) newMap.set(item.stockItemId, item);
  }

  const changes: Record<string, { old?: string; new?: string }> = {};
  let idx = 0;

  for (const [id, item] of newMap) {
    if (!oldMap.has(id)) {
      const name = await getName(id, item.itemName);
      const qty = String(item.quantity ?? "");
      const rate = String(item.rate ?? "");
      const total = String(item.totalAmount ?? item.lineTotal ?? item.totalValue ?? "");
      changes[`item_added_${++idx}`] = {
        new: `Added ${name}, quantity ${qty}, unit price ${rate}, total ${total}`,
      };
    }
  }

  for (const [id, item] of oldMap) {
    if (!newMap.has(id)) {
      const name = await getName(id, item.itemName);
      const qty = String(item.quantity ?? "");
      const rate = String(item.rate ?? "");
      const total = String(item.totalAmount ?? item.lineTotal ?? item.totalValue ?? "");
      changes[`item_removed_${++idx}`] = {
        old: `Removed ${name}, quantity ${qty}, rate ${rate}, total ${total}`,
      };
    }
  }

  for (const [id, newItem] of newMap) {
    const oldItem = oldMap.get(id);
    if (!oldItem) continue;
    const name = await getName(id, newItem.itemName ?? oldItem.itemName);
    const fieldChanges: string[] = [];
    const qn = parseMoneyInput(String(newItem.quantity ?? 0))?.toNumber() ?? NaN;
    const qo = parseMoneyInput(String(oldItem.quantity ?? 0))?.toNumber() ?? NaN;
    if (!isNaN(qn) && !isNaN(qo) && Math.abs(qn - qo) > 0.0001) {
      fieldChanges.push(`quantity from ${qo} to ${qn}`);
    }
    const rn = parseMoneyInput(String(newItem.rate ?? 0))?.toNumber() ?? NaN;
    const ro = parseMoneyInput(String(oldItem.rate ?? 0))?.toNumber() ?? NaN;
    if (!isNaN(rn) && !isNaN(ro) && Math.abs(rn - ro) > 0.0001) {
      fieldChanges.push(`unit price from ${ro} to ${rn}`);
    }
    if (fieldChanges.length) {
      changes[`item_changed_${++idx}`] = {
        new: `${name}: ${fieldChanges.join("; ")}`,
      };
    }
  }

  return changes;
}
