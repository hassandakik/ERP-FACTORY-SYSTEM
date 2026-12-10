/**
 * An error that carries the HTTP status a route should answer with. Kept in a
 * dependency-free module so domain services can throw it without importing
 * the Express helpers in httpHandlers.ts (which tests often mock).
 *
 * `code` (optional) is a message code from shared/i18n/serverMessages.ts; the
 * response then carries it next to the English message so the browser can
 * show the text in the user's language.
 */
import { formatServerMessage, type ServerMessageCode } from "@shared/i18n/serverMessages";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
    public readonly params?: Record<string, string | number>
  ) {
    super(message);
    this.name = "HttpError";
  }

  /** An HttpError whose English message comes from the message-code catalogue. */
  static coded(statusCode: number, code: ServerMessageCode, params?: Record<string, string | number>): HttpError {
    return new HttpError(statusCode, formatServerMessage(code, "en", params), code, params);
  }
}
