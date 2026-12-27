import { getErrorDetails } from "@shared/errorUtils";
import type { Request } from "express";
import { getCompanyAccessContext } from "../../security/companyAccessBoundary";
import { TransferRouteError } from "../../services/transfers/transferErrors";

export function getActiveTransferCompanyId(req: Request): number {
  try {
    return getCompanyAccessContext(req).activeCompanyId;
  } catch (error) {
    throw new TransferRouteError(
      getErrorDetails(error).status ?? 400,
      getErrorDetails(error).optionalMessage ?? "No company selected"
    );
  }
}

export function getTransferUserId(req: Request): string {
  try {
    return getCompanyAccessContext(req).userId;
  } catch (error) {
    throw new TransferRouteError(
      getErrorDetails(error).status ?? 401,
      getErrorDetails(error).optionalMessage ?? "Authentication required"
    );
  }
}
