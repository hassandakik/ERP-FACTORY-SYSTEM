/**
 * Read calls used by the ERP Payroll page. They keep the exact request and
 * error handling the page used inline (plain `fetch` with the session cookie);
 * moving them onto the shared `apiGet` pipeline is a separate change because
 * that pipeline adds headers and throws on 401.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Posting accounts (account groups excluded) for one company. */
export async function fetchLedgerPickerAccounts<T>(companyId: number): Promise<T[]> {
  const res = await fetch(`/api/ledger-accounts?companyId=${companyId}&profile=picker`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch ledger accounts");
  return (await res.json()) as T[];
}

/** `/api/payroll/bonus-locations` as raw rows; the caller validates each row. */
export async function fetchPayrollBonusLocationRows(): Promise<unknown[]> {
  const res = await fetch("/api/payroll/bonus-locations", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch payroll bonus locations");
  const payload: unknown = await res.json();
  return isRecord(payload) && Array.isArray(payload.locations) ? payload.locations : [];
}

/** An employee's ledger lines (array or `{ transactions }`, as the server sends them). */
export async function fetchEmployeeTransactionsPayload(employeeId: number): Promise<unknown> {
  const res = await fetch(`/api/accounts/employee/${employeeId}/transactions`, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch employee transactions");
  return res.json();
}

/** Sales total and quantity for one location (and the company whose sales count) in a period. */
export async function fetchPayrollSalesSummary<T>(
  locationId: string,
  range: { start: string; end: string },
  sourceCompanyId: string
): Promise<T> {
  const sourceParam = sourceCompanyId ? `&sourceCompanyId=${sourceCompanyId}` : "";
  const res = await fetch(
    `/api/payroll/sales-summary?locationId=${locationId}&startDate=${range.start}&endDate=${range.end}${sourceParam}`,
    { credentials: "include" }
  );
  if (!res.ok) throw new Error(await res.text());
  return (await res.json()) as T;
}

/** Members of an employee group, or null when the request fails. */
export async function fetchEmployeeGroupMembers<T>(groupId: number): Promise<T[] | null> {
  const res = await fetch(`/api/employee-groups/${groupId}/members`, { credentials: "include" });
  if (!res.ok) return null;
  return (await res.json()) as T[];
}

/** An employee's saved bale rates (`bale-rates`) or bale % rates (`bale-pct-rates`); [] when the request fails. */
export async function fetchEmployeeRateRows<T>(
  employeeId: number,
  kind: "bale-rates" | "bale-pct-rates"
): Promise<T[]> {
  const res = await fetch(`/api/employees/${employeeId}/${kind}`, { credentials: "include" });
  return res.ok ? ((await res.json()) as T[]) : [];
}
