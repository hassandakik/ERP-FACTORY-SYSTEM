import { CustomerRouteError } from "./customerErrors";

export interface CustomerAuditActor {
  userId: string;
  username: string;
  /** The acting role, for the account-history rules (wave 16 B). */
  role?: string | null;
}

export function parseCustomerId(value: string): number {
  const customerId = Number.parseInt(value, 10);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new CustomerRouteError(400, "Invalid customer ID");
  }
  return customerId;
}
