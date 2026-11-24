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
  entries: Array<{
    ledgerAccountId?: number | null;
    bankAccountId?: number | null;
    supplierId?: number | null;
    employeeId?: number | null;
    customerId?: number | null;
    factorySupplierId?: number | null;
    debitAmount?: string | null;
    creditAmount?: string | null;
    narration?: string | null;
  }>,
  // Wave 12: an audit written in a transaction resolves names on that transaction.
  reader: DatabaseOrTransaction = db
): Promise<EntrySnap[]> {
  // Resolve ledger account names
  const ledgerIds = [...new Set(entries.map((e) => e.ledgerAccountId).filter((id): id is number => id != null))];
  const ledgerNames: Record<number, string> = {};
  if (ledgerIds.length > 0) {
    const accts = await reader
      .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.id, ledgerIds));
    accts.forEach((a) => {
      ledgerNames[a.id] = a.name;
    });
  }

  // Resolve bank account names
  const bankIds = [...new Set(entries.map((e) => e.bankAccountId).filter((id): id is number => id != null))];
  const bankNames: Record<number, string> = {};
  if (bankIds.length > 0) {
    const bnks = await reader
      .select({ id: bankAccounts.id, name: bankAccounts.name })
      .from(bankAccounts)
      .where(inArray(bankAccounts.id, bankIds));
    bnks.forEach((b) => {
      bankNames[b.id] = b.name;
    });
  }

  // Resolve supplier names
  const supplierIds = [...new Set(entries.map((e) => e.supplierId).filter((id): id is number => id != null))];
  const supplierNames: Record<number, string> = {};
  if (supplierIds.length > 0) {
    const supps = await reader
      .select({ id: suppliers.id, name: suppliers.legalName })
      .from(suppliers)
      .where(inArray(suppliers.id, supplierIds));
    supps.forEach((s) => {
      supplierNames[s.id] = s.name;
    });
  }

  // Resolve employee names (firstName + lastName)
  const employeeIds = [...new Set(entries.map((e) => e.employeeId).filter((id): id is number => id != null))];
  const employeeNames: Record<number, string> = {};
  if (employeeIds.length > 0) {
    const emps = await reader
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
      .from(employees)
      .where(inArray(employees.id, employeeIds));
    emps.forEach((emp) => {
      employeeNames[emp.id] = `${emp.firstName} ${emp.lastName}`.trim();
    });
  }

  // Resolve customer names
  const customerIds = [...new Set(entries.map((e) => e.customerId).filter((id): id is number => id != null))];
  const customerNames: Record<number, string> = {};
  if (customerIds.length > 0) {
    const custs = await reader
      .select({ id: customers.id, name: customers.legalName })
      .from(customers)
      .where(inArray(customers.id, customerIds));
    custs.forEach((c) => {
      customerNames[c.id] = c.name;
    });
  }

  // Resolve factory supplier names
  const factorySupplierIds = [
    ...new Set(entries.map((e) => e.factorySupplierId).filter((id): id is number => id != null)),
  ];
  const factorySupplierNames: Record<number, string> = {};
  if (factorySupplierIds.length > 0) {
    const fsupps = await reader
      .select({ id: factorySuppliers.id, name: factorySuppliers.name })
      .from(factorySuppliers)
      .where(inArray(factorySuppliers.id, factorySupplierIds));
    fsupps.forEach((s) => {
      factorySupplierNames[s.id] = s.name;
    });
  }

  return entries.map((e) => {
    const account = e.ledgerAccountId
      ? (ledgerNames[e.ledgerAccountId] ?? `Account #${e.ledgerAccountId}`)
      : e.bankAccountId
        ? (bankNames[e.bankAccountId] ?? `Bank #${e.bankAccountId}`)
        : e.supplierId
          ? (supplierNames[e.supplierId] ?? `Supplier #${e.supplierId}`)
          : e.employeeId
            ? (employeeNames[e.employeeId] ?? `Employee #${e.employeeId}`)
            : e.customerId
              ? (customerNames[e.customerId] ?? `Customer #${e.customerId}`)
              : e.factorySupplierId
                ? (factorySupplierNames[e.factorySupplierId] ?? `Supplier #${e.factorySupplierId}`)
                : "—";
    const snap: EntrySnap = { account, debit: e.debitAmount || "0", credit: e.creditAmount || "0" };
    if (e.narration) snap.narration = e.narration;
    return snap;
  });
}
