import { HttpError } from "../../lib/httpError";
import { formatServerMessage, type ServerMessageCode } from "@shared/i18n/serverMessages";

/** Who is making a location change, for its audit row. */
export interface LocationActor {
  userId: string;
  username: string;
}

/**
 * A refusal from a location service. The route answers `statusCode` with
 * `{ code, message }` when the refusal has a message code, otherwise with
 * `{ message, ...details }` (details carry extra fields some refusals have
 * always sent, such as the stock counts that block a delete).
 */
export class LocationServiceError extends HttpError {
  constructor(
    statusCode: number,
    message: string,
    public readonly details: Record<string, unknown> = {},
    code?: ServerMessageCode
  ) {
    super(statusCode, message, code);
    this.name = "LocationServiceError";
  }

  static withCode(statusCode: number, code: ServerMessageCode): LocationServiceError {
    return new LocationServiceError(statusCode, formatServerMessage(code, "en"), {}, code);
  }

  /** The JSON body the route sends for this refusal (same shape as `apiError` for coded refusals). */
  body(): Record<string, unknown> {
    return this.code ? { code: this.code, message: this.message } : { message: this.message, ...this.details };
  }
}
