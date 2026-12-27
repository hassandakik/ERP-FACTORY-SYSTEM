// Extracted from ./spGoldenCoastSalesCashSettlementRoutes.ts to keep that module under the source-size cap.
import type { Request } from "express";
import type { PostingActor } from "../../../services/accounting/centralPostingEngine";

export function actorFromRequest(req: Request): PostingActor {
  const reference = typeof req.body?.reference === "string" ? req.body.reference.trim() : "";
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: reference || "Golden Coast Phase 10 Fresh Start payment",
  };
}
