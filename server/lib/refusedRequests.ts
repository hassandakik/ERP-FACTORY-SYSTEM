/**
 * Counts the errors users of each company were shown, so an administrator can
 * see which ones happen most (Settings, System diagnostics). Kept in memory for
 * this process only. Names, references and numbers are masked: the list says
 * what goes wrong, not for whom.
 */
import type { OperationalDiagnosticReport } from "@shared/operationalDiagnosticReport";

type FrequentError = OperationalDiagnosticReport["frequentErrors"][number];

const MAX_COMPANIES = 200;
const MAX_ERRORS_PER_COMPANY = 200;
const SHOWN = 15;

const byCompany = new Map<number, Map<string, FrequentError>>();

/** `Bale "B-1" is already in invoice 442` becomes `Bale … is already in invoice …`. */
export function maskErrorText(message: string): string {
  // Cut first: the message can hold text from a user, and the patterns below slow down on very long ones.
  return message
    .slice(0, 1000)
    .replace(/"[^"]*"|“[^”]*”|'[^']*'/g, "…")
    .replace(/\S*\d\S*/g, "…")
    .replace(/…(?:\s*…)+/g, "…")
    .trim()
    .slice(0, 200);
}

function dropOldest<T>(entries: Map<T, unknown>, limit: number): void {
  if (entries.size < limit) return;
  const oldest = entries.keys().next();
  if (!oldest.done) entries.delete(oldest.value);
}

export function recordRefusedRequest(input: { companyId: unknown; status: number; message: unknown }): void {
  const companyId = Number(input.companyId);
  // An expired session is not something to fix.
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || input.status === 401) return;
  const message = typeof input.message === "string" ? maskErrorText(input.message) : "";
  if (!message) return;

  let errors = byCompany.get(companyId);
  if (!errors) {
    dropOldest(byCompany, MAX_COMPANIES);
    errors = new Map();
    byCompany.set(companyId, errors);
  }
  const key = `${input.status} ${message}`;
  const count = (errors.get(key)?.count ?? 0) + 1;
  errors.delete(key);
  dropOldest(errors, MAX_ERRORS_PER_COMPANY);
  errors.set(key, { status: input.status, message, count, lastSeenAt: new Date().toISOString() });
}

/** The company's most frequent errors since the server started. */
export function frequentErrors(companyId: number | null): FrequentError[] {
  if (companyId === null) return [];
  return [...(byCompany.get(companyId)?.values() ?? [])].sort((a, b) => b.count - a.count).slice(0, SHOWN);
}

export function resetRefusedRequestsForTests(): void {
  byCompany.clear();
}
