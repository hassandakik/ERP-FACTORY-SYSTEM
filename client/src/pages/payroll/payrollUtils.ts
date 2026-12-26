import { payrollText } from "@/i18n/catalog/payroll";
export function cleanTxnDesc(desc: string): string {
  if (!desc) return "-";
  return (
    desc
      .replace(/^(SAL-DEP|SAL-WD|SAL-BON)-[\w-]+\s*/i, "")
      .replace(/\s*-\s*(SAL-DEP|SAL-WD|SAL-BON)-[\w-]+$/i, "")
      .trim() || desc
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : payrollText("payroll.unknownError");
}

/**
 * Bonus location pickers carry the source company inside the option value.
 *
 * The same physical location row can be offered under several companies: a
 * company that sells at a location it does not own (GC-LSHI) still needs that
 * location ID, paired with its own company, so the bonus reads its sales and
 * not the owner's. A bare location ID cannot express that pairing — and would
 * even collide between the "This Company" and "Other Companies" groups.
 */
export function encodeLocationOption(locationId: number | string, companyId: number | string): string {
  return `${locationId}:${companyId}`;
}

export function decodeLocationOption(value: string): { locationId: string; sourceCompanyId: string } {
  const [locationId = "", sourceCompanyId = ""] = (value || "").split(":");
  return { locationId, sourceCompanyId };
}

/** The worker-payment lines POST /api/payroll/bulk-pay-workers reads: each keyed by `employeeId`. */
export function bulkPayWorkerLines(
  workers: { id: number }[],
  amounts: Record<number, { amount?: string } | undefined>
): { employeeId: number; amount: string }[] {
  return workers.map((w) => ({ employeeId: w.id, amount: amounts[w.id]?.amount || "0" }));
}

/** DELETE /api/employees/:id confirmed past a non-zero balance (the route reads `forceDelete`). */
export function employeeForceDeleteUrl(employeeId: number): string {
  return `/api/employees/${employeeId}?forceDelete=true`;
}
