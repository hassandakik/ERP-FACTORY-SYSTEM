/**
 * Shared plumbing for the Golden Coast Phase 8 container/offload routes: the
 * posting dependencies, the route error type, the posting actor and the known
 * error responder. Used by spGoldenCoastContainerOffloadRoutes.ts and
 * spGoldenCoastFreshStartImportRoute.ts; behaviour is unchanged.
 */
import type { Request } from "express";
import type { PostingActor } from "../../services/accounting/centralPostingEngine";

export function actorFromRequest(req: Request): PostingActor {
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: "Golden Coast Phase 8 container/offload",
  };
}
