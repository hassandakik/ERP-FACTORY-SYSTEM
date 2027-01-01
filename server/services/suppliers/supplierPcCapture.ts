/**
 * Full offline mode (Phase C3): a supplier created or edited on a PC in entry
 * mode is recorded for the cloud (`supplier.create.v1`, `supplier.update.v1`)
 * in the change's own transaction, so the change and its record commit or roll
 * back together. A supplier created here keeps its local id; the cloud creates
 * its own and records which is which (server/edge/pcRecordMap.mjs).
 * Anything the cloud could not replay (a stock group, an opening or code
 * edit) is refused and rolls back. Anywhere else this does nothing.
 */
import { businessToday } from "../../lib/dateUtils";
import { randomUUID } from "node:crypto";
import type { CompanyScopedSupplier } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../db";
import { capturePcLocalEnvelopeTx, pcLocalEntryMode } from "../../offline/pcLocal/pcCapture";
import {
  PHASE9_SUPPLIER_EDIT_FIELDS,
  phase9SupplierCreateEnvelope,
  phase9SupplierUpdateEnvelope,
  type Phase9SupplierEditField,
  type Phase9SupplierEditValue,
  type Phase9SupplierUpdateEvidence,
} from "../../edge/supplierEnvelope.mjs";
import { SupplierRouteError } from "./supplierErrors";
import type { SupplierAuditActor } from "./supplierInput";

const textOrNull = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
const notSupported = () => new SupplierRouteError(423, "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED");

/** A supplier field as the offline evidence carries it (blank text is null). */
export function supplierEditValue(field: Phase9SupplierEditField, value: unknown): Phase9SupplierEditValue {
  if (field === "active") return value === true;
  if (field === "legalName") return typeof value === "string" ? value : String(value ?? "");
  return textOrNull(value);
}

const actorOf = (supplier: CompanyScopedSupplier, actor: SupplierAuditActor) => ({
  requestId: randomUUID(),
  companyId: supplier.companyId,
  actorUserId: actor.userId,
  actorUsername: actor.username,
  businessDate: businessToday(),
});

export async function capturePcSupplierCreateTx(
  tx: DbTransaction,
  created: CompanyScopedSupplier,
  input: unknown,
  actor: SupplierAuditActor
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const requested = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  // A stock group is assigned on its own route in the cloud; not replayed here.
  if (requested.stockGroupId != null) throw notSupported();
  let envelope;
  try {
    envelope = phase9SupplierCreateEnvelope({
      ...actorOf(created, actor),
      localSupplierId: created.id,
      supplier: {
        legalName: created.legalName,
        code: textOrNull(created.code),
        email: textOrNull(created.email),
        phone: textOrNull(created.phone),
        address: textOrNull(created.address),
        taxId: textOrNull(created.taxId),
        paymentTerms: textOrNull(created.paymentTerms),
        openingBalance: String(created.openingBalance ?? "0"),
        active: created.active,
      },
    });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.localSupplierId);
}

export async function capturePcSupplierUpdateTx(
  tx: DbTransaction,
  before: CompanyScopedSupplier,
  after: CompanyScopedSupplier,
  patch: Record<string, unknown>,
  actor: SupplierAuditActor
): Promise<void> {
  if (!pcLocalEntryMode()) return;
  const changed = Object.keys(patch).filter(
    (field) =>
      String(before[field as keyof CompanyScopedSupplier] ?? "") !==
      String(after[field as keyof CompanyScopedSupplier] ?? "")
  );
  if (changed.some((field) => !Object.hasOwn(PHASE9_SUPPLIER_EDIT_FIELDS, field))) throw notSupported();
  const changes: Phase9SupplierUpdateEvidence["changes"] = {};
  for (const field of Object.keys(PHASE9_SUPPLIER_EDIT_FIELDS) as Phase9SupplierEditField[]) {
    const was = supplierEditValue(field, before[field]);
    const now = supplierEditValue(field, after[field]);
    if (was !== now) changes[field] = { before: was, after: now };
  }
  if (!Object.keys(changes).length) return;
  let envelope;
  try {
    envelope = phase9SupplierUpdateEnvelope({ ...actorOf(after, actor), supplierId: after.id, changes });
  } catch {
    throw notSupported();
  }
  await capturePcLocalEnvelopeTx(tx, envelope, envelope.supplierId);
}
