import { HttpError } from "../../lib/httpError";

/**
 * A refusal from a payroll service: the route answers `statusCode` with
 * `{ message, ...details }` (details carry the extra fields some refusals
 * have always sent, such as `employee` or `pendingProductionBonus`).
 */
export class PayrollServiceError extends HttpError {
  constructor(
    statusCode: number,
    message: string,
    public readonly details: Record<string, unknown> = {}
  ) {
    super(statusCode, message);
    this.name = "PayrollServiceError";
  }
}
