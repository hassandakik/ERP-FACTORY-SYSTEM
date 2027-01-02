import type { NextFunction, Request, Response } from "express";
import {
  verifiedGoldenCoastParentScope,
  type GoldenCoastParentScope,
} from "../../services/security/goldenCoastParentScope";

/** A Golden Coast offload, or its reversal, may also write in the parent company its user belongs to. */
export async function authorizeGoldenCoastParent(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  let withParent: GoldenCoastParentScope | null;
  try {
    withParent = await verifiedGoldenCoastParentScope();
  } catch (error) {
    return next(error);
  }
  if (withParent) withParent(next);
  else next();
}
