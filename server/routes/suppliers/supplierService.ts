import { enforceCustomPartyDeletion } from "../../services/security/customPartyDeletion";
import { and, eq } from "drizzle-orm";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";

import { db, type DbTransaction } from "../../db";
import { logAudit } from "../helpers/_helpers";
import { getSupplierBalanceForContext, resolveParentCompanyId } from "../../services/helpers/supplierBalanceContext";
import { SupplierRouteError } from "../../services/suppliers/supplierErrors";
import type { SupplierAuditActor } from "../../services/suppliers/supplierInput";
import { supplierRepository } from "../../services/suppliers/supplierRepository";
import { parseSupplierStockGroupId, parseUpdateSupplierInput } from "./supplierValidation";
import { capturePcSupplierCreateTx, capturePcSupplierUpdateTx } from "../../services/suppliers/supplierPcCapture";
import { capturePcPartyDeleteTx, pcPartyDeleteSnapshotTx } from "../../offline/pcLocal/partyDeleteCapture";
import { createSupplierTx, updateSupplierTx } from "./supplierServiceHelpers";
export { createSupplierTx, updateSupplierTx, type SupplierPatch } from "./supplierServiceHelpers";

async function requireSupplier(supplierId: number, companyId: number) {
  const supplier = await supplierRepository.getById(supplierId, companyId);
  if (!supplier) throw new SupplierRouteError(404, "Supplier not found");
  return supplier;
}

/**
 * Retire a supplier (soft delete) with its audit row on the caller's
 * transaction: the one way the live route (DELETE /api/suppliers/:id) and the
 * replay of a delete made offline on a PC (server/edge/partyDeleteApply.ts)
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

    const listed = [...suppliers, ...postedHere];
    const supplierIds = listed.map((supplier) => supplier.id);
    // Counts and order checks are one query each for the whole list; balances
    // asked for together are batched by getSupplierBalanceForContext.
    const [containerCounts, suppliersWithOrders] = await Promise.all([
      supplierRepository.getContainerCounts(supplierIds, companyId),
      supplierRepository.getSupplierIdsWithPurchaseOrders(supplierIds, companyId),
    ]);

    return Promise.all(
      listed.map(async (supplier) => {
        const containerCount = containerCounts.get(supplier.id) ?? 0;
        const balanceResult = await getSupplierBalanceForContext(supplier, companyId);

        return {
          ...supplier,
          containerCount,
          balance: balanceResult.balance,
          openingBalance: balanceResult.openingBalance,
          openingBalanceSide: balanceResult.openingBalanceSide,
          balanceBasis: balanceResult.balanceBasis,
          // True for a supplier owned by another company: only this company's postings are counted.
          postedFromOtherCompany: supplier.companyId !== companyId,
          hasActivity: containerCount > 0 || balanceResult.hasActivity || suppliersWithOrders.has(supplier.id),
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

  async delete(supplierId: number, companyId: number, actor: SupplierAuditActor, delegated?: boolean) {
    const existing = await requireSupplier(supplierId, companyId);
    await db.transaction(async (tx) => {
      await enforceCustomPartyDeletion(tx, {
        delegated,
        kind: "supplier",
        companyId,
        id: supplierId,
        userId: actor.userId,
      });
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
