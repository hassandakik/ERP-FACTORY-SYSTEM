import type { voucherEntries, vouchers } from "@shared/schema";
import { knownError, knownErrorReply } from "../../lib/knownErrorReply";
import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";
import { PostingValidationError, type CentralPostingResult } from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/database-posting-dependencies/databasePostingDependencies";
import { GoldenCoastPhase8Error } from "../accounting/golden-coast-container-offload/goldenCoastContainerOffload";

export const postingDependencies = createDatabasePostingDependencies();
export const PHASE8_MAX_LINES = 100;

export type PersistedPostingResult = CentralPostingResult<
  typeof vouchers.$inferSelect,
  typeof voucherEntries.$inferSelect
>;

export class GoldenCoastPhase8RouteError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = "GC_PHASE8_INVALID", status = 400) {
    super(releaseDebtEnglish(message));
    this.name = "GoldenCoastPhase8RouteError";
    this.code = code;
    this.status = status;
  }
}

export const respondKnownError = knownErrorReply([
  knownError(GoldenCoastPhase8RouteError),
  knownError(GoldenCoastPhase8Error, { conflicts: ["GC_PHASE8_RESERVE_EXCEEDED", "GC_PHASE8_SCOPE_MISMATCH"] }),
  knownError(PostingValidationError, { status: (error) => (error.code.includes("IDEMPOTENCY") ? 409 : 400) }),
]);
