import type { Request } from "express";

export function readScanActor(req: Request) {
  const actorId = req.session.userId == null ? null : String(req.session.userId);
  const actorName = String(req.session.username ?? req.session.userId ?? "unknown");
  return { actorId, actorName };
}
