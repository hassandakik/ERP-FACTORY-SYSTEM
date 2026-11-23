// Extracted from ./create.ts
import { logger } from "../../lib/logger";
import type { Request, Response } from "express";

export function registerStockTransferCreateRoutesStep1(
  _uid: string | undefined,
  _cid: number | undefined,
  req: Request,
  res: Response
) {
  logger.info("stock transfer create started", {
    module: "stockTransfer",
    action: "create",
    userId: _uid,
    companyId: _cid,
  });
  const {
    voucherId,
    sourceLocationId,
    destinationLocationId,
    notes,
    items,
    allowNegativeInventory,
    voucherDate,
    optional,
    clientRequestId,
  } = req.body;
  // The route, not request body or editable notes, is the provenance authority.
  // Never permit a regular Stock Transfer caller to forge the order marker.
  if (req.body?.workflowOrigin !== undefined) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "Workflow origin cannot be set by the client." }),
    };
  }
  return {
    done: false as const,
    voucherId,
    sourceLocationId,
    destinationLocationId,
    notes,
    items,
    allowNegativeInventory,
    voucherDate,
    optional,
    clientRequestId,
  };
}
