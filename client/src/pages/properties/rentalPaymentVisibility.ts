import type { RentalModule } from "./config/rentalModulePolicy";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

export function resolvePaymentLogVisibility(
  isPropertiesRental: boolean,
  rentalModule: RentalModule,
  currentRole: string
) {
  const showPaymentsLog = Boolean(
    !isPropertiesRental && (rentalModule !== "FACTORY" || hasRolePermission(currentRole, "system.admin"))
  );
  return showPaymentsLog;
}

export function includeHistoricalPayments(showHistoricalPaid: boolean, usesRentExpensePaidBasis: boolean) {
  return showHistoricalPaid || usesRentExpensePaidBasis
    ? "Unavailable"
    : "Non-USD or unverified currencies — see contracts";
}
