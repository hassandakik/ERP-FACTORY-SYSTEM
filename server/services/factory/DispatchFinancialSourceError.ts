// Extracted from ./dispatchTripFinancialSource.ts
import { type DispatchFinancialSourceErrorCode } from "./dispatchTripFinancialSourceHelpers";

export class DispatchFinancialSourceError extends Error {
  constructor(
    readonly code: DispatchFinancialSourceErrorCode,
    message: string
  ) {
    super(message);
    this.name = "DispatchFinancialSourceError";
  }
}

export function refuse(code: DispatchFinancialSourceErrorCode, message: string): never {
  throw new DispatchFinancialSourceError(code, message);
}
