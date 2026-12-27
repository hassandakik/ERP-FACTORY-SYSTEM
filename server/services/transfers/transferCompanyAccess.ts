import { getErrorDetails } from "@shared/errorUtils";
import { assertCompaniesAccess, assertCompanyAccess } from "../../security/companyAccessBoundary";
import { TransferRouteError } from "./transferErrors";

export async function requireCompanyAccess(userId: string, companyIds: number[]): Promise<void> {
  try {
    await assertCompaniesAccess(userId, companyIds);
  } catch (error) {
    throw new TransferRouteError(
      getErrorDetails(error).status ?? 403,
      getErrorDetails(error).optionalMessage ?? "No access to one or both companies"
    );
  }
}

export async function requireCompanyAccountAccess(
  userId: string,
  requestedCompanyId: number,
  activeCompanyId: number | undefined
): Promise<void> {
  try {
    if (activeCompanyId === requestedCompanyId) {
      await assertCompanyAccess(userId, requestedCompanyId);
      return;
    }
    await assertCompanyAccess(userId, requestedCompanyId);
  } catch (error) {
    throw new TransferRouteError(
      getErrorDetails(error).status ?? 403,
      getErrorDetails(error).optionalMessage ?? "No access to this company"
    );
  }
}
