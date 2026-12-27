import type { Request } from "express";

export function getCompanyId(req: Request): number | null {
  return req.session.currentCompanyId ?? null;
}
