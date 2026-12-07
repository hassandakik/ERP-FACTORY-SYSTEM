/**
 * Account migration copies wrap existing voucher descriptions and line narrations
 * to retain provenance. Statements should display the original business text,
 * not those wrappers. This projection never changes a posted voucher or entry.
 */
const descriptionPrefix = /^Account migration (?:return )?from [^:\r\n]+:\s*/i;
const entryPrefix = /^(?:Moved|Returned) from (\S+)(?: - |$)/i;
const migrationNumber = /^AMR?-[0-9a-f]{8}-\d+$/i;
const clearingNarration = /^Account migration (?:return )?clearing for /i;

function unwrapDescription(value: string): string {
  let current = value;
  while (descriptionPrefix.test(current)) current = current.replace(descriptionPrefix, "");
  return current.trim();
}

function unwrapLine(value: string): string {
  let current = value.trim();
  let match: RegExpExecArray | null;
  while ((match = entryPrefix.exec(current))) {
    // A bare "Moved from <voucher>" is provenance, not a business narration.
    current = current.slice(match[0].length).trim();
  }
  return unwrapDescription(current);
}

export function presentAccountMigrationStatementRow<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const record = row as Record<string, unknown>;
  const description = typeof record.voucherDescription === "string" ? record.voucherDescription : "";
  const narration = typeof record.narration === "string" ? record.narration : "";
  const number = typeof record.voucherNumber === "string" ? record.voucherNumber : "";
  if (!descriptionPrefix.test(description) && !migrationNumber.test(number)) return row;
  // Keep an actual clearing entry identifiable on its internal clearing ledger.
  if (clearingNarration.test(narration)) return row;
  // Ledger statements can aggregate multiple entry narrations with " | ".
  const originalNarration = [...new Set(narration.split(" | ").map(unwrapLine).filter(Boolean))].join(" | ");
  const originalDescription = unwrapDescription(description);
  const particulars = originalNarration || originalDescription;
  if (!particulars) return row;
  return { ...row, voucherDescription: particulars, narration: particulars };
}
