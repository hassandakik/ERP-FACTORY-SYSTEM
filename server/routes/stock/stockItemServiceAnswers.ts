// How the stock item routes hand the session to the stock item services and answer their refusals.
import type { Request, Response } from "express";
import { StockItemServiceError, type StockItemActor } from "../../services/stockItems/stockItemServiceError";
import { getSessionUserId } from "../../lib/requestContext";

/** The signed-in user, as the stock item services record them in audit rows. */
export function stockItemActor(req: Request): StockItemActor {
  return { userId: getSessionUserId(req), username: req.session.username || "unknown" };
}

/** Answers a stock item service refusal and returns true; returns false for any other error. */
export function answerStockItemRefusal(res: Response, error: unknown): boolean {
  if (!(error instanceof StockItemServiceError)) return false;
  res.status(error.statusCode).json(error.body());
  return true;
}
