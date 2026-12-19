import type { Request } from "express";
import { id, returnMessage } from "./registerFinalizedReturnReadRoutes";
export const validBaleIds = (ids: unknown): ids is unknown[] =>
  Array.isArray(ids) && ids.length >= 1 && ids.length <= 200 && !ids.some((x) => id(x) === null);
export function selectionError(req: Request, baleIds: number[], reason: string, expected: string) {
  if (new Set(baleIds).size !== baleIds.length) return returnMessage(req, "baleDuplicate");
  if (reason.length < 5 || reason.length > 500) return returnMessage(req, "reasonRequired");
  if (req.body?.confirmReturn !== true) return returnMessage(req, "physicalConfirm");
  if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(expected)) return returnMessage(req, "refreshInvoice");
  return null;
}
