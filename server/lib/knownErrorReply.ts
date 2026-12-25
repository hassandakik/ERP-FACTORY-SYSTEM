/**
 * Answers the errors a group of routes expects with `{ code, message }`, from
 * one table. The first matching row wins, so list a subclass before its parent.
 *
 *   const replyToKnownError = knownErrorReply([
 *     knownError(SaleRouteError),
 *     knownError(SaleError, { conflicts: ["SALE_EXCEEDS_STOCK"] }),
 *   ]);
 *   if (replyToKnownError(res, error)) return;
 *   sendHttpError(res, error);
 */
import { closedPeriodErrorResponse } from "./closedPeriodError";

type ErrorClass<E extends Error> = abstract new (...args: never[]) => E;
/** The part of an Express response used here. */
type JsonResponse = { status(code: number): { json(body: unknown): unknown } };
type KnownErrorCase = (error: unknown) => { status: number; code: string; message: string } | null;

interface KnownErrorAnswer<E extends Error> {
  /** The status to send. Without it, or `conflicts`, the error's own `status` is used. */
  status?: number | ((error: E) => number);
  /** Codes answered with 409 Conflict; every other code of this error gets 400. */
  conflicts?: readonly string[];
  /** A fixed code, for an error that has none of its own. */
  code?: string;
}

/** An error with its own status and code. */
export function knownError<E extends Error & { status: number; code: string }>(type: ErrorClass<E>): KnownErrorCase;
/** An error with its own code; the table says which status to send. */
export function knownError<E extends Error & { code: string }>(
  type: ErrorClass<E>,
  answer: KnownErrorAnswer<E> & ({ status: number | ((error: E) => number) } | { conflicts: readonly string[] })
): KnownErrorCase;
/** An error without a code; the table gives both. */
export function knownError<E extends Error>(
  type: ErrorClass<E>,
  answer: KnownErrorAnswer<E> & { status: number | ((error: E) => number); code: string }
): KnownErrorCase;
export function knownError<E extends Error & { status?: number; code?: string }>(
  type: ErrorClass<E>,
  answer: KnownErrorAnswer<E> = {}
): KnownErrorCase {
  return (error) => {
    if (!(error instanceof type)) return null;
    const code = answer.code ?? String(error.code);
    let status = typeof answer.status === "function" ? answer.status(error) : answer.status;
    if (answer.conflicts) status = answer.conflicts.includes(code) ? 409 : 400;
    return { status: status ?? error.status ?? 500, code, message: error.message };
  };
}

/** Builds the reply function: true when the error was known and has been answered. */
export function knownErrorReply(
  cases: readonly KnownErrorCase[],
  options: { closedPeriod?: boolean } = {}
): (res: JsonResponse, error: unknown) => boolean {
  return (res, error) => {
    for (const match of cases) {
      const known = match(error);
      if (!known) continue;
      res.status(known.status).json({ code: known.code, message: known.message });
      return true;
    }
    const closed = options.closedPeriod ? closedPeriodErrorResponse(error) : null;
    if (!closed) return false;
    res.status(closed.status).json(closed.body);
    return true;
  };
}
