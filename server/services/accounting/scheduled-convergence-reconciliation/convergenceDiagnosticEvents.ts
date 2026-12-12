import { recordIntegrityEvent } from "../../../lib/operationalEvents";

export type ConvergenceDiagnosticOutcome = "discrepancies" | "rejected" | "failed";

const descriptions = {
  discrepancies: "Scheduled accounting or inventory reconciliation found discrepancies",
  rejected: "Scheduled reconciliation rejected untrustworthy evidence",
  failed: "Scheduled reconciliation could not complete",
} satisfies Record<ConvergenceDiagnosticOutcome, string>;

/** Report only known outcome codes and the trusted scheduled company identity. */
export function recordConvergenceDiagnosticOutcome(companyId: number, outcome: ConvergenceDiagnosticOutcome): void {
  recordIntegrityEvent(`scheduled_convergence_${outcome}`, descriptions[outcome], {
    companyId,
    severity: outcome === "discrepancies" ? "warning" : "critical",
  });
}
