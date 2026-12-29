/** Shared display settings only; this never creates or modifies accounting data.
 * Each pin and group has its own unique settings key, so concurrent additions
 * do not overwrite the whole list. Group removal leaves account pins intact.
 * All callers must authorize their active workspace and each source account. */
import { and, eq, like, or } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { systemSettings } from "@shared/schema";
import {
  placeLedgerPin,
  type LedgerPlacement,
  compareGlobalLedgerNames,
  isGlobalLedgerGroupId,
  parseGlobalLedgerAccountKey,
  type GlobalLedgerGroupAction,
  type GlobalLedgerSelections,
} from "@shared/globalLedgerPolicy";
import { db, type DbTransaction } from "../db";

const PIN_PREFIX = "global-ledger-pin-v1:";
const GROUP_PREFIX = "global-ledger-group-v1:";
const ORDER_PREFIX = "global-ledger-order-v1:";
const UNGROUPED = "1";

export async function readSharedGlobalLedgerSelections(): Promise<GlobalLedgerSelections> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(
      or(
        like(systemSettings.key, ORDER_PREFIX + "%"),
        like(systemSettings.key, PIN_PREFIX + "%"),
        like(systemSettings.key, GROUP_PREFIX + "%")
      )
    );
  const groups = rows
    .flatMap((row) => {
      const id = row.key.slice(GROUP_PREFIX.length);
      return row.key.startsWith(GROUP_PREFIX) && isGlobalLedgerGroupId(id) && row.value?.trim()
        ? [{ id, name: row.value }]
        : [];
    })
    .sort((a, b) => compareGlobalLedgerNames(a.name, b.name) || a.id.localeCompare(b.id));
  const groupIds = new Set(groups.map((group) => group.id));
  const positions = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (!row.key.startsWith(ORDER_PREFIX)) continue;
    positions.set(row.key.slice(ORDER_PREFIX.length), new Map((row.value ?? "").split(",").map((key, i) => [key, i])));
  }
  const pins = rows
    .flatMap((row) => {
      if (!row.key.startsWith(PIN_PREFIX)) return [];
      const pin = parseGlobalLedgerAccountKey(row.key.slice(PIN_PREFIX.length));
      if (!pin || row.key !== PIN_PREFIX + pin.key) return [];
      const groupId = row.value && groupIds.has(row.value) ? row.value : null;
      const position = positions.get(groupId ?? UNGROUPED)?.get(pin.key);
      return [{ accountKey: pin.key, groupId, position }];
    })
    .sort((a, b) => a.accountKey.localeCompare(b.accountKey));
  return { groups, pins };
}

type PinResult = "saved" | "missing" | "missing-group";
type PinChange = { pinned: boolean; groupId?: string | null } | { groupId: string | null; placement?: LedgerPlacement };

async function savePlacement(tx: DbTransaction, group: string, moving: string, placement: LedgerPlacement) {
  const key = ORDER_PREFIX + group;
  await tx.insert(systemSettings).values({ key, value: "" }).onConflictDoNothing({ target: systemSettings.key });
  const [order] = await tx.select().from(systemSettings).where(eq(systemSettings.key, key)).for("update");
  const pins = await tx
    .select({ key: systemSettings.key })
    .from(systemSettings)
    .where(
      or(
        eq(systemSettings.key, PIN_PREFIX + moving),
        and(like(systemSettings.key, PIN_PREFIX + "%"), eq(systemSettings.value, group))
      )
    )
    .orderBy(systemSettings.key)
    .for("update");
  const members = new Set(pins.map((row) => row.key.slice(PIN_PREFIX.length)));
  if (!members.has(moving)) return false;
  const next = placeLedgerPin((order.value ?? "").split(","), members, moving, placement);
  if (!next) return false;
  await tx
    .update(systemSettings)
    .set({ value: next.join(","), updatedAt: new Date() })
    .where(eq(systemSettings.key, key));
  return true;
}

/** Lock a destination group while writing a pin, so removing the group cannot
 * leave an assignment behind after its cleanup transaction. */
export async function changeSharedGlobalLedgerPin(accountKey: string, change: PinChange): Promise<PinResult> {
  const pin = parseGlobalLedgerAccountKey(accountKey);
  if (!pin || pin.key !== accountKey) throw new Error("Invalid Global Ledger account key");
  const key = PIN_PREFIX + accountKey;
  if ("pinned" in change && !change.pinned) {
    await db.delete(systemSettings).where(eq(systemSettings.key, key));
    return "saved";
  }
  return db.transaction(async (tx) => {
    if (change.groupId) {
      const [group] = await tx
        .select({ key: systemSettings.key })
        .from(systemSettings)
        .where(eq(systemSettings.key, GROUP_PREFIX + change.groupId))
        .for("update");
      if (!group) return "missing-group" as const;
    }
    const value = change.groupId ?? UNGROUPED;
    if ("pinned" in change) {
      // Retried/concurrent additions must not erase an existing group assignment.
      await tx.insert(systemSettings).values({ key, value }).onConflictDoNothing({ target: systemSettings.key });
    } else {
      if (change.placement) {
        if (!(await savePlacement(tx, value, accountKey, change.placement))) return "missing" as const;
      }
      const rows = await tx
        .update(systemSettings)
        .set({ value, updatedAt: new Date() })
        .where(eq(systemSettings.key, key))
        .returning({ key: systemSettings.key });
      if (!rows.length) return "missing" as const;
    }
    return "saved" as const;
  });
}

export async function changeSharedGlobalLedgerGroup(change: GlobalLedgerGroupAction): Promise<"saved" | "missing"> {
  if (change.action === "create") {
    await db.insert(systemSettings).values({ key: GROUP_PREFIX + randomUUID(), value: change.name });
    return "saved";
  }
  const key = GROUP_PREFIX + change.groupId;
  if (change.action === "rename") {
    const rows = await db
      .update(systemSettings)
      .set({ value: change.name, updatedAt: new Date() })
      .where(eq(systemSettings.key, key))
      .returning({ key: systemSettings.key });
    return rows.length ? "saved" : "missing";
  }
  return db.transaction(async (tx) => {
    const [group] = await tx
      .select({ key: systemSettings.key })
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .for("update");
    if (!group) return "missing" as const;
    await tx
      .update(systemSettings)
      .set({ value: UNGROUPED, updatedAt: new Date() })
      .where(and(like(systemSettings.key, PIN_PREFIX + "%"), eq(systemSettings.value, change.groupId)));
    await tx.delete(systemSettings).where(eq(systemSettings.key, ORDER_PREFIX + change.groupId));
    await tx.delete(systemSettings).where(eq(systemSettings.key, key));
    return "saved" as const;
  });
}
