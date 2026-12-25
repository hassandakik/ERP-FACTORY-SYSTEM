/**
 * Shared plumbing for the Golden Coast Phase 8 container/offload routes: the
 * posting dependencies, the route error type, the posting actor and the known
 * error responder. Used by spGoldenCoastContainerOffloadRoutes.ts and
 * spGoldenCoastFreshStartImportRoute.ts; behaviour is unchanged.
 */
import type { Request } from "express";
import type { voucherEntries, vouchers } from "@shared/schema";
import { knownError, knownErrorReply } from "../../lib/knownErrorReply";
import { releaseDebtEnglish } from "../../i18n/finalCloseoutEnglish";
import {
  PostingValidationError,
  type CentralPostingResult,
  type PostingActor,
} from "../../services/accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../services/accounting/database-posting-dependencies/databasePostingDependencies";
import { GoldenCoastPhase8Error } from "../../services/accounting/golden-coast-container-offload/goldenCoastContainerOffload";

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

export function actorFromRequest(req: Request): PostingActor {
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: "Golden Coast Phase 8 container/offload",
  };
}

export const respondKnownError = knownErrorReply([
  knownError(GoldenCoastPhase8RouteError),
  knownError(GoldenCoastPhase8Error, { conflicts: ["GC_PHASE8_RESERVE_EXCEEDED", "GC_PHASE8_SCOPE_MISMATCH"] }),
  knownError(PostingValidationError, { status: (error) => (error.code.includes("IDEMPOTENCY") ? 409 : 400) }),
]);
