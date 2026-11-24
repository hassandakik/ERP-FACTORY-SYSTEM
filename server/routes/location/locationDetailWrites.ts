// Extracted from ./registerLocationDetailRoutes.ts (location create/rename writes, audits and failure answers).
import { getErrorDetails } from "@shared/errorUtils";
import type { Request } from "express";
import type { z } from "zod";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { storage } from "../../storage";
import { logAudit } from "../_helpers";
import { locations } from "@shared/schema";
import { eq } from "drizzle-orm";
import { parseMoneyInput } from "../../lib/money";
import type * as schema from "./locationWriteSchemas";

type Session = Request["session"];
type NewLocation = z.infer<typeof schema.createLocationInput.body> & { companyId: number };
type CompanyLocation = NonNullable<Awaited<ReturnType<typeof storage.getLocationById>>>;

/**
 * `locations.code` is globally unique, but a tenant-scoped connection
 * must not read another company's locations to find a free code.
 * Namespace generated codes by the authenticated company ID, preserve
 * historic codes, and still check collisions inside this company.
 * Returns false when the requested code is already used in the company.
 */
export async function assignLocationCode(req: Request, parsed: NewLocation) {
  const companyId = parsed.companyId;
  if (!parsed.code) {
    const sanitized = parsed.name.trim().replace(/[^a-zA-Z0-9]/g, "");
    const baseCode = `C${req.session.currentCompanyId}-${sanitized.substring(0, 6).toUpperCase() || "LOC"}`;
    let code = baseCode;
    let suffix = 1;
    while (await storage.getLocationByCode(code, companyId)) {
      code = `${baseCode}${suffix}`;
      suffix++;
    }
    parsed.code = code;
    return true;
  }
  const existing = await storage.getLocationByCode(parsed.code, companyId);
  return !existing;
}

/** Creates the location with defaults for optional fields; the write and its audit commit together (Phase 21 B). */
export async function createLocationWithAudit(session: Session, parsed: NewLocation) {
  // Provide defaults for optional fields
  const locationData = {
    ...parsed,
    code: parsed.code!,
    city: parsed.city || "",
    state: parsed.state || "",
    country: parsed.country || "",
  };

  return db.transaction(async (tx) => {
    const written = await storage.createLocation(locationData, tx);
    await logAudit(
      {
        userId: session.userId!,
        username: session.username || "unknown",
        companyId: session.currentCompanyId!,
        action: "create",
        tableName: "locations",
        recordId: written.id,
        recordIdentifier: written.name,
        changes: {
          name: { old: null, new: written.name },
          code: { old: null, new: written.code },
          city: { old: null, new: written.city || null },
          state: { old: null, new: written.state || null },
          country: { old: null, new: written.country || null },
        },
      },
      tx
    );
    return written;
  });
}

/**
 * Logs a failed create and returns its answer. Drizzle wraps PostgreSQL errors
 * in `cause`. Keep SQL and parameter values in the server logs, never in the
 * browser toast/HTTP response.
 */
export function locationCreateFailure(error: unknown, companyId: number | undefined) {
  const details = getErrorDetails(error);
  const cause =
    typeof error === "object" && error !== null && "cause" in error ? getErrorDetails(error.cause) : undefined;
  const pgCode = cause?.code ?? details.code;
  logger.error("[POST /api/locations] Location creation failed", {
    error,
    companyId,
    pgCode,
  });
  if (pgCode === "23505") {
    return { status: 409, body: { message: "That location code is already in use. Try again." } };
  }
  if (pgCode === "42703" || pgCode === "42P01") {
    return {
      status: 503,
      body: {
        message: "The location database schema needs an administrator update.",
        code: "LOCATION_SCHEMA_OUTDATED",
      },
    };
  }
  return {
    status: 500,
    body: {
      message: "Location could not be created. Please contact an administrator.",
      code: "LOCATION_CREATE_FAILED",
    },
  };
}

function touchesWhatsAppSettings(body: Record<string, unknown>) {
  return (
    body.whatsappGroupChatId !== undefined ||
    body.whatsappGroupName !== undefined ||
    body.whatsappStockReportsEnabled !== undefined
  );
}

/** A payable deduction per quantity must be a number of at least zero. */
function isInvalidDeduction(deductionVal: number) {
  return isNaN(deductionVal) || deductionVal < 0;
}

/**
 * The rename payload (name, transfer group, payable deduction), or the 400
 * message. WhatsApp reporting fields must go through their own endpoint.
 */
export function locationPatchPayload(
  body: Record<string, unknown>
): { error: string } | { payload: Record<string, unknown> } {
  if (touchesWhatsAppSettings(body)) {
    return { error: "Use the location WhatsApp settings endpoint to change WhatsApp reporting configuration" };
  }

  const { name, transferWaGroupChatId, supplierPartnerPayableDeductionPerQty } = body;
  if (!name || typeof name !== "string" || !name.trim()) {
    return { error: "name is required" };
  }

  const updatePayload: Record<string, unknown> = { name: name.trim() };
  if (transferWaGroupChatId !== undefined) {
    updatePayload.transferWaGroupChatId = transferWaGroupChatId || null;
  }
  if (supplierPartnerPayableDeductionPerQty !== undefined) {
    const deductionVal = parseMoneyInput(supplierPartnerPayableDeductionPerQty)?.toNumber() ?? NaN;
    if (isInvalidDeduction(deductionVal)) {
      return { error: "supplierPartnerPayableDeductionPerQty must be >= 0" };
    }
    updatePayload.supplierPartnerPayableDeductionPerQty = deductionVal.toFixed(4);
  }
  return { payload: updatePayload };
}

/** Phase 21 (B): the write and its audit commit together. */
export async function updateLocationWithAudit(
  session: Session,
  location: CompanyLocation,
  locationId: number,
  updatePayload: Record<string, unknown>
) {
  return db.transaction(async (tx) => {
    const [written] = await tx.update(locations).set(updatePayload).where(eq(locations.id, locationId)).returning();

    const _locChanges: Record<string, { old?: unknown; new?: unknown }> = {};
    if (location.name !== written.name) _locChanges.name = { old: location.name, new: written.name };
    await logAudit(
      {
        userId: session.userId!,
        username: session.username || "unknown",
        companyId: session.currentCompanyId!,
        action: "update",
        tableName: "locations",
        recordId: written.id,
        recordIdentifier: written.name,
        changes: _locChanges,
      },
      tx
    );
    return written;
  });
}
