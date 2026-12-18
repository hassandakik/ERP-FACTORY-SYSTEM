import { PostingValidationError } from "./centralPostingEngine";

export function positiveId(value: unknown, field: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new PostingValidationError("VOUCHER_REVERSAL_INVALID", `${field} must be a positive integer`);
  }
  return id;
}
