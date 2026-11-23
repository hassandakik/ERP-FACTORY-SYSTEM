import { and, eq, ne } from "drizzle-orm";
import { companyScopedSuppliers, type CompanyScopedSupplier } from "@shared/schema/supplierCompanyScope";
import { stockGroups } from "@shared/schema";

import { db, type DbTransaction } from "../../db";
import { logAudit } from "../_helpers";
import {
  assertAccountChangeAllowed,
  countAccountLines,
  lockAccountRow,
} from "../../services/accounting/accountHistoryPolicy";
import { getSupplierBalanceForContext, resolveParentCompanyId } from "../helpers/supplierBalanceHelpers";
import { SupplierRouteError } from "./supplierErrors";
import type { SupplierAuditActor } from "./supplierRequestContext";
import { supplierRepository } from "./supplierRepository";
import { parseCreateSupplierInput, parseSupplierStockGroupId, parseUpdateSupplierInput } from "./supplierValidation";
import { capturePcSupplierCreateTx, capturePcSupplierUpdateTx } from "./supplierPcCapture";
import { capturePcPartyDeleteTx, pcPartyDeleteSnapshotTx } from "../../offline/pcLocal/partyDeleteCapture";

async function requireSupplier(supplierId: number, companyId: number) {
  const supplier = await supplierRepository.getById(supplierId, companyId);
  if (!supplier) throw new SupplierRouteError(404, "Supplier not found");
  return supplier;
}

function supplierAuditChanges(existing: Record<string, unknown>, updated: Record<string, unknown>) {
  const changes: Record<string, { old?: unknown; new?: unknown }> = {};
  for (const field of [
    "legalName",
    "code",
    "phone",
    "email",
    "address",
    "taxId",
    "paymentTerms",
    "openingBalance",
    "active",
  ] as const) {
    if (String(existing?.[field] ?? "") !== String(updated?.[field] ?? "")) {
      changes[field] = { old: existing?.[field], new: updated?.[field] };
    }
  }
  return changes;
}

async function supplierCodeTaken(tx: DbTransaction, companyId: number, code: string): Promise<boolean> {
  const found = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, companyId), eq(companyScopedSuppliers.code, code)))
    .limit(1);
  return found.length > 0;
}

/** A free code derived from the name (as the live route always did when none was asked for). */
async function generatedSupplierCode(tx: DbTransaction, companyId: number, legalName: string): Promise<string> {
  const baseCode =
    legalName
      .trim()
      .replace(/[^a-zA-Z0-9]/g, "")
      .substring(0, 6)
      .toUpperCase() || "SUP";
  let code = baseCode;
  let suffix = 1;
  while (await supplierCodeTaken(tx, companyId, code)) {
    code = `${baseCode}${suffix}`;
    suffix += 1;
  }
  return code;
}

/**
 * A new supplier and its audit row on the caller's transaction: the one way the
 * live route (POST /api/suppliers) and the replay of a supplier created offline
 * on a PC (server/edge/phase9SupplierCreateApply.ts) create a supplier. A code
 * asked for that is taken is refused, unless `takenCode` is "generate" (the
 * replay: the PC chose its code without seeing the cloud's), when one is
 * derived from the name instead.
 */
export async function createSupplierTx(
  tx: DbTransaction,
  companyId: number,
  input: unknown,
  actor: SupplierAuditActor,
  { takenCode = "refuse" }: { takenCode?: "refuse" | "generate" } = {}
): Promise<CompanyScopedSupplier> {
  const parsed = parseCreateSupplierInput(input, companyId);
  const requested = parsed.code?.trim();
  let code: string;
  if (requested && !(await supplierCodeTaken(tx, companyId, requested))) code = requested;
  else if (requested && takenCode === "refuse") {
    throw new SupplierRouteError(400, "Supplier code already exists in this company");
  } else code = await generatedSupplierCode(tx, companyId, parsed.legalName);
  const { role: _role, ...auditActor } = actor;
  // Wave 16 (B): created and audited in one transaction.
  const [created] = await tx
    .insert(companyScopedSuppliers)
    .values({
      ...parsed,
      code,
      email: parsed.email || "",
      phone: parsed.phone || "",
      address: parsed.address || "",
      taxId: parsed.taxId || "",
      paymentTerms: parsed.paymentTerms || "",
    })
    .returning();
  await logAudit(
    {
      ...auditActor,
      companyId,
      action: "create",
      tableName: "suppliers",
      recordId: created.id,
      recordIdentifier: created.legalName,
      changes: {
        companyId: { old: null, new: companyId },
        name: { old: null, new: created.legalName },
        code: { old: null, new: created.code },
        phone: { old: null, new: created.phone || null },
        email: { old: null, new: created.email || null },
        address: { old: null, new: created.address || null },
        openingBalance: { old: null, new: created.openingBalance || "0" },
      },
    },
    tx
  );
  return created;
}

export type SupplierPatch = ReturnType<typeof parseUpdateSupplierInput>;

/**
 * One supplier edit on the caller's transaction: the one way the live route
 * (PATCH /api/suppliers/:id) and the replay of an edit made offline on a PC
 * (server/edge/phase9SupplierUpdateApply.ts) change a supplier. Wave 16 (B):
 * the history rules (a supplier with posted lines changes its opening only by
 * an Admin or Owner) and the audit row in the transaction of the change; the
 * opening-balance lock refuses it after a close.
 */
export async function updateSupplierTx(
  tx: DbTransaction,
  supplierId: number,
  companyId: number,
  parsed: SupplierPatch,
  actor: SupplierAuditActor
): Promise<{ before: CompanyScopedSupplier; row: CompanyScopedSupplier }> {
  const { role, ...auditActor } = actor;
  await lockAccountRow(tx, "suppliers", supplierId);
  const [before] = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.id, supplierId), eq(companyScopedSuppliers.companyId, companyId)));
  if (!before) throw new SupplierRouteError(404, "Supplier not found");
  // These checks belong on the shared transaction, not only the HTTP wrapper:
  // offline replay and future callers must not bypass company ownership.
  if (parsed.code && parsed.code !== before.code) {
    const [duplicate] = await tx
      .select({ id: companyScopedSuppliers.id })
      .from(companyScopedSuppliers)
      .where(
        and(
          eq(companyScopedSuppliers.companyId, companyId),
          eq(companyScopedSuppliers.code, parsed.code),
          ne(companyScopedSuppliers.id, supplierId)
        )
      )
      .limit(1);
    if (duplicate) throw new SupplierRouteError(400, "Supplier code already exists in this company");
  }
  if (parsed.stockGroupId != null) {
    const [ownedGroup] = await tx
      .select({ id: stockGroups.id })
      .from(stockGroups)
      .where(and(eq(stockGroups.id, parsed.stockGroupId), eq(stockGroups.companyId, companyId)))
      .limit(1);
    if (!ownedGroup) throw new SupplierRouteError(404, "Stock group not found");
  }
  const after = { ...before, ...parsed };
  assertAccountChangeAllowed({
    role,
    lines: await countAccountLines(tx, [["supplier_id", supplierId]]),
    opening: {
      // This schema does not write the side, so only the amount can change here.
      before: { amount: before.openingBalance },
      after: { amount: after.openingBalance },
      defaultSide: "Cr",
    },
  });
  const [row] = await tx
    .update(companyScopedSuppliers)
    .set(parsed)
    .where(and(eq(companyScopedSuppliers.id, supplierId), eq(companyScopedSuppliers.companyId, companyId)))
    .returning();
  await logAudit(
    {
      ...auditActor,
      companyId,
      action: "update",
      tableName: "suppliers",
      recordId: row.id,
      recordIdentifier: row.legalName,
      changes: supplierAuditChanges(before, row),
    },
    tx
  );
  return { before, row };
}

/**
 * Retire a supplier (soft delete) with its audit row on the caller's
 * transaction: the one way the live route (DELETE /api/suppliers/:id) and the
 * replay of a delete made offline on a PC (server/edge/phase9PartyDeleteApply.ts)
 * remove one. Wave 16 (B): retired and audited in one transaction.
 */
export async function deleteSupplierTx(
  tx: DbTransaction,
  existing: {
    id: number;
    companyId: number;
    legalName: string;
    code: string;
    phone: string | null;
    email: string | null;
    openingBalance: string | null;
  },
  actor: SupplierAuditActor
) {
  const { role: _role, ...auditActor } = actor;
  const [deleted] = await tx
    .update(companyScopedSuppliers)
    .set({ deletedAt: new Date(), active: false })
    .where(and(eq(companyScopedSuppliers.id, existing.id), eq(companyScopedSuppliers.companyId, existing.companyId)))
    .returning({ id: companyScopedSuppliers.id });
  if (!deleted) throw new SupplierRouteError(404, "Supplier not found");
  await logAudit(
    {
      ...auditActor,
      companyId: existing.companyId,
      action: "delete",
      tableName: "suppliers",
      recordId: existing.id,
      recordIdentifier: existing.legalName,
      changes: {
        name: { old: existing.legalName, new: null },
        code: { old: existing.code, new: null },
        phone: { old: existing.phone || null, new: null },
        email: { old: existing.email || null, new: null },
        openingBalance: { old: existing.openingBalance || "0", new: null },
      },
    },
    tx
  );
}

export const supplierService = {
  async list(companyId: number, search: string, allowParentFallback = false) {
    const suppliers = await supplierRepository.list(companyId, search);
    if (!allowParentFallback) return suppliers;

    // PO Import and other explicitly opted-in master-data pickers may use the
    // linked parent as an inherited supplier source. Keep ordinary supplier
    // routes strict to the active company so a foreign supplier ID cannot be
    // selected outside an intentional inheritance flow.
    const parentCompanyId = await resolveParentCompanyId(companyId);
    if (parentCompanyId === companyId) return suppliers;

    const parentSuppliers = await supplierRepository.list(parentCompanyId, search);
    const deduplicated = new Map<number, (typeof suppliers)[number]>();
    for (const supplier of [...suppliers, ...parentSuppliers]) {
      deduplicated.set(supplier.id, supplier);
    }

    return [...deduplicated.values()].sort((a, b) => {
      const nameOrder = a.legalName.localeCompare(b.legalName);
      return nameOrder !== 0 ? nameOrder : a.id - b.id;
    });
  },

  async stats(companyId: number) {
    let suppliers = await supplierRepository.listAll(companyId);
    if (suppliers.length === 0) {
      const parentCompanyId = await resolveParentCompanyId(companyId);
      if (parentCompanyId !== companyId) {
        suppliers = await supplierRepository.listAll(parentCompanyId);
      }
    }
    // A supplier of another company that this company posted to (owner
    // decision 2): its payable counts here, so it is listed with the lines
    // this company booked. Its opening stays in its own company.
    const listedIds = new Set(suppliers.map((supplier) => supplier.id));
    const postedHere = (await supplierRepository.listPostedFromOtherCompanies(companyId)).filter(
      (supplier) => !listedIds.has(supplier.id)
    );

    return Promise.all(
      [...suppliers, ...postedHere].map(async (supplier) => {
        const [containerCount, balanceResult, purchaseOrders] = await Promise.all([
          supplierRepository.getContainerCount(supplier.id, companyId),
          getSupplierBalanceForContext(supplier, companyId),
          supplierRepository.getPurchaseOrders(supplier.id, companyId),
        ]);

        return {
          ...supplier,
          containerCount,
          balance: balanceResult.balance,
          openingBalance: balanceResult.openingBalance,
          openingBalanceSide: balanceResult.openingBalanceSide,
          balanceBasis: balanceResult.balanceBasis,
          // True for a supplier owned by another company: only this company's postings are counted.
          postedFromOtherCompany: supplier.companyId !== companyId,
          hasActivity: containerCount > 0 || balanceResult.hasActivity || purchaseOrders.length > 0,
        };
      })
    );
  },

  get(supplierId: number, companyId: number) {
    return requireSupplier(supplierId, companyId);
  },

  async balance(supplierId: number, companyId: number) {
    const supplier = await requireSupplier(supplierId, companyId);
    const { balance, openingBalance, openingBalanceSide, balancesByCurrency, historicalBaseBalance, balanceBasis } =
      await getSupplierBalanceForContext(supplier, companyId);
    return { balance, openingBalance, openingBalanceSide, balancesByCurrency, historicalBaseBalance, balanceBasis };
  },

  async create(companyId: number, input: unknown, actor: SupplierAuditActor) {
    return db.transaction(async (tx) => {
      const created = await createSupplierTx(tx, companyId, input, actor);
      // On a PC in entry mode the supplier is recorded for the cloud in the
      // same transaction (Phase C3); elsewhere this does nothing.
      await capturePcSupplierCreateTx(tx, created, input, actor);
      return created;
    });
  },

  async update(supplierId: number, companyId: number, input: unknown, actor: SupplierAuditActor) {
    const existing = await requireSupplier(supplierId, companyId);
    const parsed = parseUpdateSupplierInput(input);

    if (parsed.code && parsed.code !== existing.code) {
      const duplicate = await supplierRepository.getByCode(parsed.code, companyId);
      if (duplicate && duplicate.id !== supplierId) {
        throw new SupplierRouteError(400, "Supplier code already exists in this company");
      }
    }

    const updated = await db.transaction(async (tx) => {
      const { before, row } = await updateSupplierTx(tx, supplierId, companyId, parsed, actor);
      // On a PC in entry mode the edit is recorded for the cloud in the same
      // transaction (Phase C3); elsewhere this does nothing.
      await capturePcSupplierUpdateTx(tx, before, row, parsed, actor);
      return row;
    });
    return updated;
  },

  async delete(supplierId: number, companyId: number, actor: SupplierAuditActor) {
    const existing = await requireSupplier(supplierId, companyId);
    await db.transaction(async (tx) => {
      // A PC in entry mode records the delete for the cloud (Phase D3).
      const beforeSha256 = await pcPartyDeleteSnapshotTx(tx, "supplier", companyId, supplierId);
      await deleteSupplierTx(tx, existing, actor);
      await capturePcPartyDeleteTx(tx, "supplier", { companyId, id: supplierId, beforeSha256, actor });
    });
  },

  async assignStockGroup(supplierId: number, companyId: number, input: unknown, actor: SupplierAuditActor) {
    const supplier = await requireSupplier(supplierId, companyId);
    const stockGroupId = parseSupplierStockGroupId(input);
    if (stockGroupId !== null && !(await supplierRepository.stockGroupExists(stockGroupId, companyId))) {
      throw new SupplierRouteError(404, "Stock group not found");
    }

    // Phase 21 (B): the change and its audit commit together.
    const updated = await db.transaction(async (tx) => {
      const row = await supplierRepository.updateStockGroup(supplierId, companyId, stockGroupId, tx);
      if (!row) throw new SupplierRouteError(404, "Supplier not found");
      await logAudit(
        {
          ...actor,
          companyId,
          action: "update",
          tableName: "suppliers",
          recordId: supplierId,
          recordIdentifier: supplier.legalName,
          changes: { stockGroupId: { old: supplier.stockGroupId ?? null, new: stockGroupId } },
        },
        tx
      );
      return row;
    });

    return updated;
  },
};
