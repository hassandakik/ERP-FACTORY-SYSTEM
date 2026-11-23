// Extracted from ./erpSupplierReturnCommitRoutes.ts
import { assertActiveCompanyAccess } from "../security/companyAccessBoundary";
import { type ReturnCommitRow } from "./erpSupplierReturnCommitValidation";
import type { Request } from "express";

export async function handlePostErpSupplierReturnsCommitStep1(req: Request) {
  const { activeCompanyId: companyId } = await assertActiveCompanyAccess(req);
  const body = req.body as {
    requestKey?: string;
    supplierId?: number | null;
    returnDate?: string;
    reason?: string;
    fileName?: string;
    lines?: Array<{ offloadItemId?: number; quantity?: string }>;
    requestedRows?: ReturnCommitRow[];
  };
  return { companyId, body };
}
