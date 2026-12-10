// Location create, read and rename. Moved from server/routes/location/locationDetailWrites.ts and
// the handlers in registerLocationDetailRoutes.ts; the routes now only parse the request and answer.
import { getErrorDetails } from "@shared/errorUtils";
import { locations, type InsertLocation } from "@shared/schema";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { parseMoneyInput } from "../../lib/money";
import { storage } from "../../storage";
import { writeAuditEvent } from "../audit";
import { LocationServiceError, type LocationActor } from "./locationServiceError";
import { getLocationWhatsAppSettingsMap, withLocationWhatsAppSettings } from "./locationWhatsAppSettingsStore";

type CompanyLocation = NonNullable<Awaited<ReturnType<typeof storage.getLocationById>>>;

/** The validated create body (the location fields without its company). */
export type NewLocationInput = Omit<InsertLocation, "companyId">;

/**
 * `locations.code` is globally unique, but a tenant-scoped connection
 * must not read another company's locations to find a free code.
 * Namespace generated codes by the authenticated company ID, preserve
 * historic codes, and still check collisions inside this company.
 * Returns null when the requested code is already used in the company.
 */
async function assignLocationCode(companyId: number, name: string, code: string | null | undefined) {
  if (!code) {
    const sanitized = name.trim().replace(/[^a-zA-Z0-9]/g, "");
    const baseCode = `C${companyId}-${sanitized.substring(0, 6).toUpperCase() || "LOC"}`;
    let candidate = baseCode;
    let suffix = 1;
    while (await storage.getLocationByCode(candidate, companyId)) {
      candidate = `${baseCode}${suffix}`;
      suffix++;
    }
    return candidate;
  }
  const existing = await storage.getLocationByCode(code, companyId);
  return existing ? null : code;
}

/**
 * Creates a location in the company with defaults for optional fields; the
 * write and its audit commit together (Phase 21 B).
 */
export async function createCompanyLocation(input: {
  companyId: number | undefined;
  body: NewLocationInput;
  actor: LocationActor;
}) {
  const { companyId, actor } = input;
  if (!companyId) throw new LocationServiceError(400, "No company selected");

  const parsed = { ...input.body, companyId };
  const code = await assignLocationCode(companyId, parsed.name, parsed.code);
  if (!code) {
    throw new LocationServiceError(409, "Location code already exists. Choose another code or name.");
  }

  const locationData = {
    ...parsed,
    code,
    city: parsed.city || "",
    state: parsed.state || "",
    country: parsed.country || "",
  };

  return db.transaction(async (tx) => {
    const written = await storage.createLocation(locationData, tx);
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId,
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

/** One location of the session company, with its WhatsApp stock-report settings. */
export async function getCompanyLocationDetail(input: { companyId: number | undefined; locationIdParam: string }) {
  const locationId = parseInt(input.locationIdParam);
  if (isNaN(locationId)) throw LocationServiceError.withCode(400, "INVALID_LOCATION_ID");

  const location = await storage.getLocationById(locationId);
  if (!location) throw new LocationServiceError(404, "Location not found");
  if (location.companyId !== input.companyId) {
    throw new LocationServiceError(403, "Access denied: Location belongs to a different company");
  }

  const settingsMap = await getLocationWhatsAppSettingsMap(location.companyId);
  return withLocationWhatsAppSettings(location, settingsMap.get(location.id));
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
 * The rename payload (name, transfer group, payable deduction). WhatsApp
 * reporting fields must go through their own endpoint.
 */
function locationPatchPayload(body: Record<string, unknown>): Record<string, unknown> {
  if (touchesWhatsAppSettings(body)) {
    throw new LocationServiceError(
      400,
      "Use the location WhatsApp settings endpoint to change WhatsApp reporting configuration"
    );
  }

  const { name, transferWaGroupChatId, supplierPartnerPayableDeductionPerQty } = body;
  if (!name || typeof name !== "string" || !name.trim()) {
    throw new LocationServiceError(400, "name is required");
  }

  const updatePayload: Record<string, unknown> = { name: name.trim() };
  if (transferWaGroupChatId !== undefined) {
    updatePayload.transferWaGroupChatId = transferWaGroupChatId || null;
  }
  if (supplierPartnerPayableDeductionPerQty !== undefined) {
    const deductionVal = parseMoneyInput(supplierPartnerPayableDeductionPerQty)?.toNumber() ?? NaN;
    if (isInvalidDeduction(deductionVal)) {
      throw new LocationServiceError(400, "supplierPartnerPayableDeductionPerQty must be >= 0");
    }
    updatePayload.supplierPartnerPayableDeductionPerQty = deductionVal.toFixed(4);
  }
  return updatePayload;
}

/** Phase 21 (B): the write and its audit commit together. */
async function updateLocationWithAudit(
  actor: LocationActor,
  companyId: number | undefined,
  location: CompanyLocation,
  updatePayload: Record<string, unknown>
) {
  return db.transaction(async (tx) => {
    const [written] = await tx.update(locations).set(updatePayload).where(eq(locations.id, location.id)).returning();

    const changes: Record<string, { old?: unknown; new?: unknown }> = {};
    if (location.name !== written.name) changes.name = { old: location.name, new: written.name };
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username,
        companyId: companyId!,
        action: "update",
        tableName: "locations",
        recordId: written.id,
        recordIdentifier: written.name,
        changes,
      },
      tx
    );
    return written;
  });
}

/**
 * Renames a location of the session company (and sets its transfer group and
 * payable deduction when given). WhatsApp destination changes are refused here
 * so this cannot bypass the WhatsApp management permission.
 */
export async function renameCompanyLocation(input: {
  companyId: number | undefined;
  locationIdParam: string;
  body: Record<string, unknown>;
  actor: LocationActor;
}) {
  const locationId = parseInt(input.locationIdParam);
  if (isNaN(locationId)) throw LocationServiceError.withCode(400, "INVALID_LOCATION_ID");

  const location = await storage.getLocationById(locationId);
  if (!location) throw new LocationServiceError(404, "Location not found");
  if (location.companyId !== input.companyId) throw new LocationServiceError(403, "Access denied");

  const payload = locationPatchPayload(input.body);
  return updateLocationWithAudit(input.actor, input.companyId, location, payload);
}
