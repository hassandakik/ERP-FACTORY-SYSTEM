// Extracted from ./spGoldenCoastEquitySalesCashSettlementRoutes.ts to keep that module under the source-size cap.
import type { Request } from "express";
import type { PostingActor } from "../../../services/accounting/centralPostingEngine";

export function actorFromRequest(req: Request): PostingActor {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: reason || "Golden Coast GC Sales Cash settlement from equity",
  };
}
