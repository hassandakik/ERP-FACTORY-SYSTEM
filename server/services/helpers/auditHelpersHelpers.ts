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
    const cached = nameCache.get(id);
    if (cached !== undefined) return cached;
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
