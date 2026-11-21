/**
 * Full offline mode (Phase C3): cloud apply handlers for suppliers created
 * (`supplier.create.v1`) and edited (`supplier.update.v1`) offline on a PC.
 *
 * Create: the cloud creates its own supplier through the live route's service
 * (createSupplierTx) on the receipt's transaction and records which cloud
 * supplier the PC's local id became, so a replay creates nothing and later
 * entries naming it resolve. The PC's code is kept when the cloud does not use
 * it yet; otherwise one is derived from the name. As for customers (owner
 * decision 2026-11-20), a supplier with the same name or phone as an existing
 * one is held (PHASE9_SUPPLIER_POSSIBLE_DUPLICATE); an Admin or Developer
 * creates it as new, or approves it as the existing supplier (`mergeInto`,
 * refused while the PC's supplier carries an opening balance).
 *
 * Edit: a field the cloud still holds at the PC's `before` value takes the
 * PC's value; one the cloud changed meanwhile is a clash, held
 * (PHASE9_SUPPLIER_EDIT_CLASH) with the cloud's version kept until approved.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { ZodError } from "zod";
import * as schema from "@shared/schema";
import type { DbTransaction } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { createSupplierTx, updateSupplierTx, type SupplierPatch } from "../routes/suppliers/supplierService";
import { SupplierRouteError } from "../routes/suppliers/supplierErrors";
import { supplierEditValue } from "../routes/suppliers/supplierPcCapture";
import { Phase9ApplyRefusal, Phase9EventConflict } from "./phase9CloudEventStore.mjs";
import {
  PHASE9_SUPPLIER_DUPLICATE_CONFLICT,
  PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT,
  type Phase9SupplierCreatePayload,
  type Phase9SupplierEditField,
  type Phase9SupplierUpdatePayload,
} from "./phase9SupplierEnvelope.mjs";
import {
  PHASE9_PC_RECORD_TYPES,
  readPhase9PcRecordMapping,
  recordPhase9PcRecordMapping,
} from "./phase9PcRecordMap.mjs";

type Queryable = Pick<PoolClient, "query">;

interface Phase9SupplierEvent<P> {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: P;
  payloadSha256: string;
}
export type Phase9SupplierCreateEvent = Phase9SupplierEvent<Phase9SupplierCreatePayload>;
export type Phase9SupplierUpdateEvent = Phase9SupplierEvent<Phase9SupplierUpdatePayload>;

export interface Phase9SupplierResult {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

type Context = {
  readonly overrideConflicts: readonly string[];
  readonly siteId?: string;
  readonly pcRecordSite?: string;
  readonly mergeInto?: number;
};

// The replay cannot repeat a Create Only user's verified-create check; the
// others may not change suppliers.
const NOT_PERMITTED_ROLES = new Set(["View Only", "Create Only", "ERP Tester", "POS"]);
const PHONE_DIGITS_MIN = 7;
const PHONE_KEY_DIGITS = 9;
const COLUMNS: Readonly<Record<Phase9SupplierEditField, string>> = Object.freeze({
  legalName: "legal_name",
  email: "email",
  phone: "phone",
  address: "address",
  taxId: "tax_id",
  paymentTerms: "payment_terms",
  active: "active",
});

async function actorRole(client: Queryable, event: Phase9SupplierEvent<unknown>): Promise<string> {
  const access = await client.query(
    `SELECT u.active, r.role, r.pos_view_only
       FROM users u
       JOIN user_company_roles r ON r.user_id = u.id AND r.company_id = $2
      WHERE u.id = $1`,
    [event.actorUserId, event.companyId]
  );
  const row = access.rows[0];
  if (!row || row.active !== true) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ACCESS_REVOKED", { actorUserId: event.actorUserId });
  }
  if (row.pos_view_only === true || NOT_PERMITTED_ROLES.has(String(row.role))) {
    throw new Phase9EventConflict("PHASE9_ACTOR_ROLE_NOT_PERMITTED", {
      actorUserId: event.actorUserId,
      role: String(row.role),
    });
  }
  return String(row.role);
}

const authorize = async (client: Queryable, event: Phase9SupplierEvent<unknown>) => {
  await actorRole(client, event);
};

const txOf = (client: Queryable) => drizzle(client as PoolClient, { schema }) as unknown as DbTransaction;

/** A refusal by the supplier service (or its input check) needs a decision; anything else is retried. */
function refusedAs(code: string, error: unknown): never {
  if (error instanceof SupplierRouteError || error instanceof ZodError) {
    throw new Phase9EventConflict(code, { message: getErrorMessage(error) });
  }
  throw error;
}

/** Cloud suppliers with the same name (ignoring case and spaces) or the same phone (last 9 digits). */
async function lookalikes(client: Queryable, companyId: number, legalName: string, phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const phoneKey = digits.length >= PHONE_DIGITS_MIN ? digits.slice(-PHONE_KEY_DIGITS) : "";
  const found = await client.query(
    `SELECT id, code, legal_name, phone FROM suppliers
      WHERE company_id = $1 AND deleted_at IS NULL
        AND (lower(btrim(legal_name)) = lower(btrim($2))
             OR ($3::text <> '' AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), length($3::text)) = $3::text))
      ORDER BY id LIMIT 5`,
    [companyId, legalName, phoneKey]
  );
  return found.rows.map((row) => ({
    supplierId: Number(row.id),
    code: String(row.code),
    legalName: String(row.legal_name),
    phone: row.phone == null ? null : String(row.phone),
  }));
}

async function applyCreate(
  client: Queryable,
  event: Phase9SupplierCreateEvent,
  context: Context = { overrideConflicts: [] }
): Promise<Phase9SupplierResult> {
  const p = event.payload;
  const site = context.pcRecordSite ?? context.siteId;
  if (!site) throw new Phase9ApplyRefusal("PHASE9_PC_RECORD_SITE_MISSING");
  const type = PHASE9_PC_RECORD_TYPES.supplier;
  const mapped = await readPhase9PcRecordMapping(client, site, event.companyId, type, p.localSupplierId);
  if (mapped !== null) return { outcome: "already-present", cloudRef: mapped, businessDate: p.businessDate };

  // Serialise creates per company so a look-alike and the next code cannot race.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('phase9-supplier-create'), $1)", [event.companyId]);
  const mapping = { siteId: site, companyId: event.companyId, operationId: event.operationId, recordType: type };
  const approved = context.overrideConflicts.includes(PHASE9_SUPPLIER_DUPLICATE_CONFLICT);
  if (approved && context.mergeInto !== undefined) {
    const target = await client.query(
      "SELECT id FROM suppliers WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL",
      [context.mergeInto, event.companyId]
    );
    if (!target.rows.length) {
      throw new Phase9EventConflict("PHASE9_SUPPLIER_MERGE_TARGET_MISSING", { mergeInto: context.mergeInto });
    }
    // An opening balance the PC recorded would silently disappear in a merge.
    if (Number(p.supplier.openingBalance) !== 0) {
      throw new Phase9EventConflict("PHASE9_SUPPLIER_MERGE_OPENING_BALANCE", {
        mergeInto: context.mergeInto,
        openingBalance: p.supplier.openingBalance,
      });
    }
    await recordPhase9PcRecordMapping(client, { ...mapping, localId: p.localSupplierId, cloudId: context.mergeInto });
    return { outcome: "already-present", cloudRef: context.mergeInto, businessDate: p.businessDate };
  }
  if (!approved) {
    const candidates = await lookalikes(client, event.companyId, p.supplier.legalName, p.supplier.phone);
    if (candidates.length) {
      throw new Phase9EventConflict(PHASE9_SUPPLIER_DUPLICATE_CONFLICT, {
        legalName: p.supplier.legalName,
        phone: p.supplier.phone,
        candidates,
      });
    }
  }
  const s = p.supplier;
  let createdId: number;
  try {
    const created = await createSupplierTx(
      txOf(client),
      event.companyId,
      {
        legalName: s.legalName,
        ...(s.code ? { code: s.code } : {}),
        email: s.email ?? "",
        phone: s.phone ?? "",
        address: s.address ?? "",
        taxId: s.taxId ?? "",
        paymentTerms: s.paymentTerms ?? "",
        openingBalance: s.openingBalance,
        active: s.active,
      },
      { userId: event.actorUserId, username: p.actorUsername },
      { takenCode: "generate" }
    );
    createdId = created.id;
  } catch (error) {
    refusedAs("PHASE9_SUPPLIER_CREATE_REFUSED", error);
  }
  await recordPhase9PcRecordMapping(client, { ...mapping, localId: p.localSupplierId, cloudId: createdId });
  return { outcome: "cloud-applied", cloudRef: createdId, businessDate: p.businessDate };
}

async function verifyCreate(client: Queryable, event: Phase9SupplierCreateEvent, result: Phase9SupplierResult) {
  const row = await client.query(
    `SELECT s.legal_name FROM factory_edge_pc_record_map m
       JOIN suppliers s ON s.id = m.cloud_id
      WHERE m.record_type = 'supplier' AND m.local_id = $1 AND m.cloud_id = $2
        AND m.company_id = $3 AND s.company_id = $3`,
    [event.payload.localSupplierId, result.cloudRef, event.companyId]
  );
  if (row.rows.length < 1) return false;
  return result.outcome !== "cloud-applied" || String(row.rows[0].legal_name) === event.payload.supplier.legalName;
}

const editFields = (event: Phase9SupplierUpdateEvent) =>
  Object.keys(event.payload.changes) as Phase9SupplierEditField[];

async function currentSupplier(client: Queryable, event: Phase9SupplierUpdateEvent, lock: boolean) {
  const found = lock
    ? await client.query(
        `SELECT id, legal_name, email, phone, address, tax_id, payment_terms, active FROM suppliers
          WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL FOR UPDATE`,
        [event.payload.supplierId, event.companyId]
      )
    : await client.query(
        `SELECT id, legal_name, email, phone, address, tax_id, payment_terms, active FROM suppliers
          WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL`,
        [event.payload.supplierId, event.companyId]
      );
  return found.rows[0] as Record<string, unknown> | undefined;
}

async function applyUpdate(
  client: Queryable,
  event: Phase9SupplierUpdateEvent,
  context: Context = { overrideConflicts: [] }
): Promise<Phase9SupplierResult> {
  const p = event.payload;
  const role = await actorRole(client, event);
  const row = await currentSupplier(client, event, true);
  if (!row) throw new Phase9EventConflict("PHASE9_SUPPLIER_EDIT_TARGET_GONE", { supplierId: p.supplierId });
  const clashes = [];
  const patch: Record<string, string | boolean> = {};
  for (const field of editFields(event)) {
    const { before, after } = p.changes[field]!;
    const cloud = supplierEditValue(field, row[COLUMNS[field]]);
    if (cloud === after) continue;
    if (cloud !== before) clashes.push({ field, before, pc: after, cloud });
    // The supplier columns keep empty text as "" (the live route's choice).
    patch[field] = after ?? "";
  }
  if (clashes.length && !context.overrideConflicts.includes(PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT)) {
    throw new Phase9EventConflict(PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT, { supplierId: p.supplierId, clashes });
  }
  if (!Object.keys(patch).length) {
    return { outcome: "already-present", cloudRef: p.supplierId, businessDate: p.businessDate };
  }
  try {
    await updateSupplierTx(txOf(client), p.supplierId, event.companyId, patch as SupplierPatch, {
      userId: event.actorUserId,
      username: p.actorUsername,
      role,
    });
  } catch (error) {
    refusedAs("PHASE9_SUPPLIER_EDIT_REFUSED", error);
  }
  return { outcome: "cloud-applied", cloudRef: p.supplierId, businessDate: p.businessDate };
}

async function verifyUpdate(client: Queryable, event: Phase9SupplierUpdateEvent, result: Phase9SupplierResult) {
  if (result.cloudRef !== event.payload.supplierId) return false;
  const row = await currentSupplier(client, event, false);
  return (
    !!row &&
    editFields(event).every(
      (field) => supplierEditValue(field, row[COLUMNS[field]]) === event.payload.changes[field]!.after
    )
  );
}

export const phase9SupplierCreateApplyHandler = Object.freeze({
  authorize,
  apply: applyCreate,
  verify: verifyCreate,
});
export const phase9SupplierUpdateApplyHandler = Object.freeze({
  authorize,
  apply: applyUpdate,
  verify: verifyUpdate,
});
