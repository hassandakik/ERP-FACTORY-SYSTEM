import { SupplierRouteError } from "./supplierErrors";

export interface SupplierAuditActor {
  userId: string;
  username: string;
  /** The acting role, for the account-history rules (wave 16 B). */
  role?: string | null;
}

export function parseSupplierId(value: string): number {
  const supplierId = Number.parseInt(value, 10);
  if (!Number.isInteger(supplierId) || supplierId <= 0) {
    throw new SupplierRouteError(400, "Invalid supplier ID");
  }
  return supplierId;
}
