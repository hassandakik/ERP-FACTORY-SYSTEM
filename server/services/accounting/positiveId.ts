import { PostingValidationError } from "./centralPostingEngine";
import { positiveIdCheck } from "../../lib/requiredValue";

export const positiveId = positiveIdCheck((message) => new PostingValidationError("VOUCHER_REVERSAL_INVALID", message));
