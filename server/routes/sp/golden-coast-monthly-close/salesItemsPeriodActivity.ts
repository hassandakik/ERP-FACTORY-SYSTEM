// Extracted from ./spGoldenCoastMonthlyCloseRoutes.ts to keep that module under the source-size cap.
import type { Request } from "express";
import type { PostingActor } from "../../../services/accounting/centralPostingEngine";

export function actorFromRequest(req: Request): PostingActor {
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: String(req.body?.reason ?? req.body?.reference ?? "Golden Coast monthly close").trim(),
  };
}
