import { HttpError } from "../../lib/httpError";

/** Who is making a stock item change, for its audit row. */
export interface StockItemActor {
  userId: string;
  username: string;
}

/**
 * A refusal from a stock item service. The route answers `statusCode` with
 * `{ message }` — the body these routes have always sent for a refusal.
 */
export class StockItemServiceError extends HttpError {
  constructor(statusCode: number, message: string) {
    super(statusCode, message);
    this.name = "StockItemServiceError";
  }

  /** The JSON body the route sends for this refusal. */
  body(): { message: string } {
    return { message: this.message };
  }
}
