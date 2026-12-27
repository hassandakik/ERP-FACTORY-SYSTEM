import type { Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { TransferRouteError } from "../../services/transfers/transferErrors";

export function sendTransferRouteError(res: Response, error: unknown, fallbackStatus: number): Response {
  const statusCode = error instanceof TransferRouteError ? error.statusCode : fallbackStatus;
  return res.status(statusCode).json({ message: getErrorMessage(error) });
}
