import { db, type DatabaseOrTransaction } from "../../db";
import { logger } from "../../lib/logger";
import {
  auditLog,
  ledgerAccounts,
  bankAccounts,
  suppliers,
  employees,
  customers,
  factorySuppliers,
} from "@shared/schema";
import { inArray } from "drizzle-orm";
import { currentAuditActor } from "../../services/audit/auditActorContext";
import { normalizeAuditAction } from "./auditHelpersHelpers";
import type { AuditAction, EntrySnap, AuditChangeValue } from "./auditHelpersHelpers";
export {
  buildVoucherChangesForCreate,
  buildVoucherChangesForDelete,
  buildVoucherChangesForUpdate,
  buildItemLevelChanges,
} from "./auditHelpersHelpers";
export type { AuditAction } from "./auditHelpersHelpers";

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

// ── Voucher entry party names, used by the audit snapshot above ──

export type VoucherEntryParties = {
  ledgerAccountId?: number | null;
  bankAccountId?: number | null;
  supplierId?: number | null;
  employeeId?: number | null;
  customerId?: number | null;
  factorySupplierId?: number | null;
};

type PartyKey = keyof VoucherEntryParties;
type NamesById = Record<number, string>;
export type VoucherEntryPartyNames = Record<PartyKey, NamesById>;

// Party references in account priority order: an entry is labelled by the
// first one it carries. Unresolved ids fall back to "<label> #<id>".
const ENTRY_PARTIES: ReadonlyArray<{ key: PartyKey; fallbackLabel: string }> = [
  { key: "ledgerAccountId", fallbackLabel: "Account" },
  { key: "bankAccountId", fallbackLabel: "Bank" },
  { key: "supplierId", fallbackLabel: "Supplier" },
  { key: "employeeId", fallbackLabel: "Employee" },
  { key: "customerId", fallbackLabel: "Customer" },
  { key: "factorySupplierId", fallbackLabel: "Supplier" },
];

function distinctPartyIds(entries: readonly VoucherEntryParties[], key: PartyKey): number[] {
  return [...new Set(entries.map((e) => e[key]).filter((id): id is number => id != null))];
}

// Loads names only when there is something to look up.
async function lookupNames(
  ids: number[],
  load: (ids: number[]) => Promise<Array<{ id: number; name: string }>>
): Promise<NamesById> {
  const names: NamesById = {};
  if (ids.length > 0) {
    const rows = await load(ids);
    rows.forEach((row) => {
      names[row.id] = row.name;
    });
  }
  return names;
}

// Resolves every referenced party's name, one query per party kind, in
// account priority order.
export async function resolveVoucherEntryPartyNames(
  entries: readonly VoucherEntryParties[],
  reader: DatabaseOrTransaction
): Promise<VoucherEntryPartyNames> {
  const ledgerNames = await lookupNames(distinctPartyIds(entries, "ledgerAccountId"), (ledgerIds) =>
    reader
      .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.id, ledgerIds))
  );
  const bankNames = await lookupNames(distinctPartyIds(entries, "bankAccountId"), (bankIds) =>
    reader
      .select({ id: bankAccounts.id, name: bankAccounts.name })
      .from(bankAccounts)
      .where(inArray(bankAccounts.id, bankIds))
  );
  const supplierNames = await lookupNames(distinctPartyIds(entries, "supplierId"), (supplierIds) =>
    reader
      .select({ id: suppliers.id, name: suppliers.legalName })
      .from(suppliers)
      .where(inArray(suppliers.id, supplierIds))
  );
  const employeeNames = await lookupNames(distinctPartyIds(entries, "employeeId"), async (employeeIds) => {
    const emps = await reader
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
      .from(employees)
      .where(inArray(employees.id, employeeIds));
    return emps.map((emp) => ({ id: emp.id, name: `${emp.firstName} ${emp.lastName}`.trim() }));
  });
  const customerNames = await lookupNames(distinctPartyIds(entries, "customerId"), (customerIds) =>
    reader
      .select({ id: customers.id, name: customers.legalName })
      .from(customers)
      .where(inArray(customers.id, customerIds))
  );
  const factorySupplierNames = await lookupNames(distinctPartyIds(entries, "factorySupplierId"), (factorySupplierIds) =>
    reader
      .select({ id: factorySuppliers.id, name: factorySuppliers.name })
      .from(factorySuppliers)
      .where(inArray(factorySuppliers.id, factorySupplierIds))
  );

  return {
    ledgerAccountId: ledgerNames,
    bankAccountId: bankNames,
    supplierId: supplierNames,
    employeeId: employeeNames,
    customerId: customerNames,
    factorySupplierId: factorySupplierNames,
  };
}

// The entry's account label: the name of the first party it references, or "—".
export function voucherEntryAccountLabel(entry: VoucherEntryParties, names: VoucherEntryPartyNames): string {
  for (const { key, fallbackLabel } of ENTRY_PARTIES) {
    const id = entry[key];
    if (id) return names[key][id] ?? `${fallbackLabel} #${id}`;
  }
  return "—";
}
