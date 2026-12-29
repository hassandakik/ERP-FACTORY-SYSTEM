import type { Request } from "express";
import { centralizedSupplierErrorResponse } from "./centralizedSupplierError";
import { closedPeriodErrorResponse } from "./closedPeriodError";
import type { ErrorFact } from "@shared/errorFacts";
import { apiError } from "@shared/i18n/serverMessages";
import { duplicateRefusal, linkRefusal, requiredColumnRefusal, type DatabaseRefusal } from "./databaseRefusal";
import { explainedMessage, writtenForUser } from "./explainedError";
import { HttpError } from "./httpError";
import { logger } from "./logger";
import { PostingValidationError } from "../services/accounting/postingValidationError";
import { CompanyIsolationError } from "../services/security/companyIsolationPolicy";

// Intersect with the globally-augmented `Request["user"]` shape (see the
// Express namespace augmentation in server/index.ts) so this stays a valid
// subtype of Request. User IDs are varchar in the schema, hence `string`.
export interface AuthenticatedRequest extends Request {
  user?: NonNullable<Request["user"]> & {
    id?: string;
    role?: string;
  };
}

export { HttpError };

export function getAuthenticatedUserId(request: {
  user?: Pick<NonNullable<AuthenticatedRequest["user"]>, "id">;
}): string {
  const userId = request.user?.id;
  if (!userId) {
    throw HttpError.coded(401, "NOT_AUTHENTICATED");
  }
  return userId;
}

/**
 * The answer to a request a guard refused for a reason that is safe to show, or null: 409 for a
 * write the database refused, 403 for a request that names a company other than the open one.
 */
function guardResponse(error: unknown) {
  if (error instanceof CompanyIsolationError) return { status: 403, body: apiError("ROLE_FORBIDDEN") };
  return closedPeriodErrorResponse(error) ?? centralizedSupplierErrorResponse(error);
}

// The failure can come after an earlier step was stored, so it never claims that nothing was saved.
const DATABASE_FAILURE_MESSAGE = "The database did not finish. Check if it was saved before retrying.";

/** Drizzle's wrapper, whose message is the SQL text and its parameters. */
function isFailedQuery(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("Failed query:");
}

const UNEXPECTED_FAILURE_MESSAGE = "Unexpected server error";

export function getErrorMessage(error: unknown): string {
  // A database guard's reason sits under Drizzle's "Failed query" wrapper;
  // surface the reason instead of the SQL text.
  const refusal = guardResponse(error);
  if (refusal) return refusal.body.message;
  if (isFailedQuery(error)) {
    // The query text belongs in the log, not on the screen.
    logger.error("Database refused a request", { module: "db", action: "failedQuery", error });
    return translateDatabaseError(error)?.message ?? DATABASE_FAILURE_MESSAGE;
  }
  return error instanceof Error ? explainedMessage(error) : UNEXPECTED_FAILURE_MESSAGE;
}

// Legacy route registrars still call this helper as a global. Keep one shared
// implementation while those registrars are migrated to explicit imports.
(globalThis as typeof globalThis & { getErrorMessage?: typeof getErrorMessage }).getErrorMessage = getErrorMessage;

/**
 * HTTP status for an error caught by a route: the status an HttpError carries
 * (for example 400 for a missing exchange rate), 409 when a database
 * guard refused the write (closed books, a centralized supplier), otherwise
 * the route's fallback.
 */
export function errorStatus(error: unknown, fallback = 500): number {
  if (error instanceof HttpError) return error.statusCode;
  if (error instanceof PostingValidationError) return 400;
  return guardResponse(error)?.status ?? fallback;
}

/**
 * JSON body for an error caught by a route: the message, plus the closed-period
 * code when the guard refused the write. Clients that keep a request identity
 * until they see a definite outcome need the code: a 409 without one reads as
 * "outcome uncertain", so the identity would be kept and the stored refusal
 * replayed after the period is reopened.
 */
export function errorBody(error: unknown): {
  message: string;
  code?: string;
  params?: Record<string, string | number>;
  facts?: readonly ErrorFact[];
} {
  const refusal = guardResponse(error);
  if (refusal) return refusal.body;
  if (error instanceof HttpError) return httpErrorBody(error);
  return { message: getErrorMessage(error) || UNEXPECTED_FAILURE_MESSAGE };
}

/** The message of an HttpError with its code, params and facts, leaving out the ones it does not have. */
function httpErrorBody(error: HttpError): ReturnType<typeof errorBody> {
  return {
    ...(error.code ? { code: error.code } : {}),
    ...(error.code && error.params ? { params: error.params } : {}),
    ...(error.facts?.length ? { facts: error.facts } : {}),
    message: error.message,
  };
}

export function getErrorStack(error: unknown): string | undefined {
  return error instanceof Error ? error.stack : undefined;
}

type DatabaseErrorLike = {
  code?: unknown;
  constraint?: unknown;
  detail?: unknown;
  column?: unknown;
  cause?: unknown;
};

function databaseErrorLike(error: unknown): DatabaseErrorLike | null {
  if (!error || typeof error !== "object") return null;
  const outer = error as DatabaseErrorLike;
  const cause = outer.cause;
  if (cause && typeof cause === "object") {
    const inner = cause as DatabaseErrorLike;
    if (typeof inner.code === "string") return inner;
  }
  return outer;
}

/** A row with the same unique value was saved first. Drizzle wraps the database error, so the code is on its cause. */
export function isUniqueViolation(error: unknown): boolean {
  return databaseErrorLike(error)?.code === "23505";
}

function refusedWrite(status: number, refusal: DatabaseRefusal | null, fallback: string): HttpError {
  return HttpError.about(status, refusal?.message ?? fallback, refusal?.facts ?? []);
}

/**
 * Translate database/domain conflicts into stable client-facing HTTP failures.
 * Names the duplicate value or missing field when it is one a user recognises
 * (databaseRefusal.ts); SQL text and constraint names are never forwarded.
 */
export function translateDatabaseError(error: unknown): HttpError | null {
  const candidate = databaseErrorLike(error);
  const code = typeof candidate?.code === "string" ? candidate.code : null;
  if (!code) return null;

  switch (code) {
    case "23502": // not_null_violation
      return refusedWrite(
        400,
        requiredColumnRefusal(candidate?.column),
        "The request contains invalid database values."
      );
    case "23514": // check_violation
    case "22P02": // invalid_text_representation
    case "22003": // numeric_value_out_of_range
      return new HttpError(400, "The request contains invalid database values.");
    case "23503": // foreign_key_violation
      return refusedWrite(
        409,
        linkRefusal(candidate?.detail),
        "The request conflicts with an existing or missing related record."
      );
    case "23505": // unique_violation
      return refusedWrite(
        409,
        duplicateRefusal(candidate?.detail),
        "A record with the same unique value already exists."
      );
    case "40001": // serialization_failure
    case "40P01": // deadlock_detected
    case "55P03": // lock_not_available
      return new HttpError(409, "The record changed concurrently. Reload and try again.");
    case "NO_DATA_FOUND":
    case "P0002":
      return new HttpError(404, "The requested record was not found.");
    case "LOCKED_PERIOD":
    case "ACCOUNTING_PERIOD_LOCKED":
      return new HttpError(409, "The accounting period is locked.");
    case "STALE_RECORD":
    case "STALE_WRITE":
      return new HttpError(409, "The record is stale. Reload and try again.");
    default:
      return null;
  }
}

/** A deadlock, serialization failure or lock timeout: nothing was saved, and the same request can succeed later. */
export function isTemporaryDatabaseError(error: unknown): boolean {
  const code = databaseErrorLike(error)?.code;
  return code === "40001" || code === "40P01" || code === "55P03";
}

/** The part of an Express response that `sendHttpError` writes to. */
export interface HttpErrorResponse {
  status(code: number): { json(body: unknown): unknown };
}

/** What a route says about a failure it did not expect. Write both by hand: never pass on an error's own text. */
export interface FailureReply {
  /** Shown instead of the error's own text, for example "Unable to load the ledger. Please try again." */
  message?: string;
  /** Never added to a refusal: the browser reads a 409 without a code as "may have been saved" and keeps its request id. */
  code?: string;
}

/** For a route with nothing better to say: the same text the live server shows for any hidden failure. */
export const UNEXPECTED_FAILURE: FailureReply = apiError("UNEXPECTED_FAILURE");

/**
 * Answers a failed request: the status and code an HttpError carries, 409 with
 * its code for a closed period, a plain message for a database refusal, and 500
 * for anything else, with the route's own message and code if it gives them.
 * A temporary database error answers 503, not 409, because
 * the offline queue retries 5xx by itself but holds a 409 for a person.
 */
export function sendHttpError(response: HttpErrorResponse, error: unknown, reply: FailureReply = {}): void {
  const known = error instanceof HttpError || error instanceof PostingValidationError || guardResponse(error);
  const translated = known ? null : translateDatabaseError(error);
  if (known) {
    response.status(errorStatus(error)).json(errorBody(error));
  } else if (translated) {
    const status = isTemporaryDatabaseError(error) ? 503 : translated.statusCode;
    response.status(status).json(httpErrorBody(translated));
  } else {
    // With its own message the route keeps the error to itself, so it is not logged here either.
    const body = reply.message ? { message: writtenForUser(reply.message) } : errorBody(error);
    response.status(500).json(reply.code ? { code: reply.code, ...body } : body);
  }
}
