/**
 * An error that carries the HTTP status a route should answer with. Kept in a
 * dependency-free module so domain services can throw it without importing
 * the Express helpers in httpHandlers.ts (which tests often mock).
 *
 * `code` (optional) is a message code from shared/i18n/serverMessages.ts; the
 * response then carries it next to the English message so the browser can
 * show the text in the user's language.
 *
 * `facts` (optional) name the records the error is about; the error help panel
 * lists them. Build them with `errorFacts({ bale: "B-1001" })`.
 */
import { errorFacts, type ErrorFact } from "@shared/errorFacts";
import { formatServerMessage, type ServerMessageCode } from "@shared/i18n/serverMessages";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
    public readonly params?: Record<string, string | number>,
    public readonly facts?: readonly ErrorFact[]
  ) {
    super(message);
    this.name = "HttpError";
  }

  /** A refusal that names the records it is about, with an optional code for the error help panel. */
  static about(statusCode: number, message: string, facts: readonly ErrorFact[], code?: string): HttpError {
    return new HttpError(statusCode, message, code, undefined, facts);
  }

  /** An HttpError whose English message comes from the message-code catalogue. */
  static coded(statusCode: number, code: ServerMessageCode, params?: Record<string, string | number>): HttpError {
    return new HttpError(statusCode, formatServerMessage(code, "en", params), code, params);
  }
}

/** The same as a reply body: `res.status(409).json(refusalBody("Barcode already exists", { barcode }))`. */
export function refusalBody(message: string, facts: Parameters<typeof errorFacts>[0]) {
  return { message, facts: errorFacts(facts) };
}
