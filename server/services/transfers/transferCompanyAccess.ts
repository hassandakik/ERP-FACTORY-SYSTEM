import { getErrorDetails } from "@shared/errorUtils";
import { assertCompaniesAccess, assertCompanyAccess } from "../../security/companyAccessBoundary";
import { withAuthorizedPostingCompany } from "../accounting/erp-voucher-posting/erpVoucherPosting";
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

/**
 * Runs a transfer with both of its companies in scope, once the user's
 * membership in each is checked. The request is bound to its active company
 * only, so without this the other company's ledger accounts read as missing
 * and its clearing account cannot be created.
 */
export async function withTransferCompanies<T>(
  userId: string,
  [fromCompanyId, toCompanyId]: readonly [from: number, to: number],
  run: () => Promise<T>
): Promise<T> {
  await requireCompanyAccess(userId, [fromCompanyId, toCompanyId]);
  return withAuthorizedPostingCompany(fromCompanyId, () => withAuthorizedPostingCompany(toCompanyId, run));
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
