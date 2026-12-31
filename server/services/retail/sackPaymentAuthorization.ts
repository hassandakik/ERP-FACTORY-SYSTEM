// Extracted from ./factorySackSettlement.ts
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { type DbTransaction } from "../../db";
import { getCompanyRequestRuntimeContext } from "../security/companyRequestRuntimeContext";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { SackCompanyAccessError } from "./sackCompanyPermissions";
import { sackPaymentEnabled, type TripIdentity } from "./factorySackPaymentContracts";
import {
  readFactorySackTripReconciliationTx,
  resolveFactorySackTripForIntakeTx,
} from "./readFactorySackTripReconciliation";

export async function prepare(tx: DbTransaction, companyId: number, sackId: number) {
  const request = getCompanyRequestRuntimeContext();
  if (request?.companyId !== companyId || !hasRolePermissionIgnoringCase(request.role, "company.owner_or_developer"))
    throw new SackCompanyAccessError("Paired cash posting requires an authorized Retail finance owner");
  if (!sackPaymentEnabled()) throw Error("Paired sack payments are disabled");
  const source = await resolveFactorySackTripForIntakeTx(tx, companyId, sackId);
  const review = await readFactorySackTripReconciliationTx(tx, source);
  if (!review.paymentAvailable)
    throw new SackCompanyAccessError(
      "Unrestricted Owner or Developer membership and voucher permissions in both companies are required to post cash"
    );
  const trip: TripIdentity = {
    ...source,
    financialId: review.financialId,
    revision: review.revision,
    sourceFingerprint: review.sourceFingerprint,
  };
  await assertTransactionCompanyScope(tx, companyId);
  return { review, trip, userId: request.userId };
}
