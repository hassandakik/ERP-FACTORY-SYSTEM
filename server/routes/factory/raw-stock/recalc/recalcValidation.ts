import type { RecalcFingerprintInputs } from "../../../../services/factory/raw-stock-recalc/cost-math";
import type { Request, Response } from "express";
import { getErrorMessage } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { computeRecalcFingerprint } from "../../../../services/factory/raw-stock-recalc";
import { ExpiredRepairTokenError } from "../../../../services/factory/repairToken";
import { RecalcTokenPayload } from "./_helpers";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export function logApplyFailure(err: unknown, res: Response) {
  logger.error("[raw-stock recalc apply] error:", { error: err });
  res.status(500).json({ message: getErrorMessage(err) || "Failed to apply recalculation" });
}

export function hasStaleFingerprint(tokenFingerprint: string, freshFingerprint: string | undefined) {
  return tokenFingerprint && freshFingerprint && freshFingerprint !== tokenFingerprint;
}

export function readFingerprints(inputs: RecalcFingerprintInputs | null, tokenPayload: RecalcTokenPayload, id: number) {
  const freshFingerprint = inputs ? computeRecalcFingerprint(inputs) : undefined;
  const tokenFingerprint = tokenPayload.fingerprintByContainer[id];
  return { freshFingerprint, tokenFingerprint };
}

export function matchContainerIds(tokenPayload: RecalcTokenPayload, parsedIds: number[]) {
  const sameIds =
    tokenPayload.containerIds.length === parsedIds.length &&
    tokenPayload.containerIds.every((id, i) => id === parsedIds[i]);
  return sameIds;
}

export function respondToTokenError(err: unknown, res: Response) {
  if (err instanceof ExpiredRepairTokenError) {
    return res.status(400).json({ code: "TOKEN_EXPIRED", message: err.message });
  }
  return res.status(400).json({
    code: "INVALID_TOKEN",
    message: "confirmationToken does not match this exact recalc request — re-run the dry-run preview first.",
  });
}

export function getFactoryCompanyId(req: Request) {
  const companyId = resolveActiveCompanyId(req);
  return companyId;
}
