import Decimal from "decimal.js";
import type { RentalPostingError } from "./rentalPaymentPostingServiceTypes";

export function validatePrepaidBalance(
  actualPrepaid: Decimal,
  prior: Decimal,
  remainingPayable: Decimal,
  chunk: Decimal
) {
  if (!actualPrepaid.eq(prior) || remainingPayable.lt(chunk) || !remainingPayable.gt("0.005")) {
    const error: RentalPostingError = new Error(
      "RENTAL_PREPAID_SOURCE_REQUIRES_REVIEW: posted prepaid vouchers and monthly rent do not agree"
    );
    error.status = 409;
    throw error;
  }
}
