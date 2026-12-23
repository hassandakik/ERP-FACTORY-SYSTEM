import type { NextFunction, Request, Response } from "express";

/**
 * Booking Info is a private customer-order field: only Admin, Owner and
 * Developer see it in order listings, and it is free text of bounded length.
 */
const BOOKING_INFO_VIEWER_ROLES = ["admin", "owner", "developer"];
const BOOKING_INFO_MAX_LENGTH = 2000;

export function canViewBookingInfo(session: { currentRole?: string | null; role?: string | null }): boolean {
  const role = (session.currentRole || session.role || "").toLowerCase();
  return BOOKING_INFO_VIEWER_ROLES.includes(role);
}

export function isValidBookingInfo(value: unknown): value is string {
  return typeof value === "string" && value.length <= BOOKING_INFO_MAX_LENGTH;
}

const PRIVATE_FIELDS = ["bookingInfo", "agentName"];

/** The order routes answer with the whole order; blank its private fields for everyone who may not see them. */
export function hidePrivateBookingInfo(req: Request, res: Response, next: NextFunction) {
  const send = res.json.bind(res);
  res.json = (body: unknown) => {
    if (!body || typeof body !== "object" || Array.isArray(body) || canViewBookingInfo(req.session)) return send(body);
    const hidden = PRIVATE_FIELDS.filter((field) => field in body).map((field) => [field, null]);
    return send(hidden.length ? { ...body, ...Object.fromEntries(hidden) } : body);
  };
  next();
}
