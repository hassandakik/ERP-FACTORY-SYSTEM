/** Persisted journal descriptions are stable accounting evidence, not interface copy. */
export function stockChargeJournalDescription(reference: string, action?: "reverse" | "revise"): string {
  if (!action) return `Stock Transfer Order charges - ${reference}`;
  return `Stock Transfer Order charge ${action === "reverse" ? "reversal" : "revision"} - ${reference}`;
}
