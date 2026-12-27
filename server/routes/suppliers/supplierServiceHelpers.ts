// Extracted from ./supplierService.ts
import { stockGroups } from "@shared/schema";
import { and, eq, ne } from "drizzle-orm";
import { companyScopedSuppliers, type CompanyScopedSupplier } from "@shared/schema/supplierCompanyScope";
import { type DbTransaction } from "../../db";
import { logAudit } from "../helpers/_helpers";
import {
  assertAccountChangeAllowed,
  countAccountLines,
  lockAccountRow,
} from "../../services/accounting/account/accountHistoryPolicy";
import { SupplierRouteError } from "../../services/suppliers/supplierErrors";
import type { SupplierAuditActor } from "../../services/suppliers/supplierInput";
import { parseCreateSupplierInput, parseUpdateSupplierInput } from "./supplierValidation";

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
