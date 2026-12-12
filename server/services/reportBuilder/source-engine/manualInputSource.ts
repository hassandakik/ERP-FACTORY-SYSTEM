import { and, desc, eq, lte } from "drizzle-orm";
import type { z } from "zod";
import type { DatabaseOrTransaction } from "../../../db";
import { reportManualInputHistory, reportTemplates } from "@shared/schema";
import { manualValueSchema, type ManualInputSelection } from "@shared/reportBuilder/manualInputs";
import {
  ReportSourceError,
  type ReportSourceDescriptor,
  type ReportSourceRequest,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";
export const MANUAL_INPUT_DESCRIPTOR: ReportSourceDescriptor = {
  id: "manual-inputs",
  label: "Versioned report-only manual inputs",
  basis: "report-manual-input",
  notes:
    "Explicit typed keys; latest effective revision at UTC reporting day start. Expiry exclusive, no fallback. Not ledger data.",
  columns: [
    ...["companyId", "recordId", "revision"].map((key) => ({ key, type: "integer" as const, nullable: false })),
    ...["inputKey", "kind", "revisionId", "templateId", "reason", "createdBy"].map((key) => ({
      key,
      type: "text" as const,
      nullable: false,
    })),
    ...["effectiveAt", "createdAt"].map((key) => ({ key, type: "timestamp" as const, nullable: false })),
    { key: "expiresAt", type: "timestamp", nullable: true },
    ...["currency", "unit", "text"].map((key) => ({ key, type: "text" as const, nullable: true })),
    { key: "amount", type: "decimal", nullable: true },
    { key: "date", type: "date", nullable: true },
    { key: "flag", type: "boolean", nullable: true },
  ],
};
type Revision = typeof reportManualInputHistory.$inferSelect;
type ManualEntry = ManualInputSelection["entries"][number];
type ManualValue = z.output<typeof manualValueSchema>;

function isEffectiveRevision(row: Revision | undefined, entry: ManualEntry, cutoff: Date): row is Revision {
  if (!row || row.inputKey !== entry.key || row.effectiveAt > cutoff) return false;
  return !(row.expiresAt && row.expiresAt <= cutoff);
}

/** The stored value keeps the declared kind, currency (also on the row) and unit. */
function storedValueMatches(value: ManualValue, entry: ManualEntry, rowCurrency: string | null): boolean {
  if (value.kind !== entry.kind) return false;
  if (value.kind === "money")
    return entry.kind === "money" && value.currency === entry.currency && rowCurrency === value.currency;
  if (value.kind === "quantity" && (entry.kind !== "quantity" || value.unit !== entry.unit)) return false;
  return rowCurrency === null;
}

function manualValueColumns(value: ManualValue) {
  return {
    currency: value.kind === "money" ? value.currency : null,
    unit: value.kind === "quantity" ? value.unit : null,
    amount: "amount" in value ? value.amount : null,
    text: value.kind === "text" ? value.text : null,
    date: value.kind === "date" ? value.date : null,
    flag: value.kind === "boolean" ? value.flag : null,
  };
}

export function projectManualRevision(
  row: Revision | undefined,
  entry: ManualEntry,
  cutoff: Date,
  recordId: number
): ReportSourceRow {
  if (!isEffectiveRevision(row, entry, cutoff))
    throw new ReportSourceError("MISSING_RECORD", "Required effective manual input unavailable or expired");
  const parsed = manualValueSchema.safeParse(row.value);
  if (!parsed.success) throw new ReportSourceError("SOURCE_CONTRACT", "Invalid stored manual input");
  const value = parsed.data;
  if (!storedValueMatches(value, entry, row.currency))
    throw new ReportSourceError("SOURCE_CONTRACT", "Manual input type or unit changed");
  return {
    companyId: row.companyId,
    recordId,
    templateId: row.templateId,
    revisionId: row.id,
    revision: row.revision,
    inputKey: row.inputKey,
    kind: value.kind,
    reason: row.reason,
    createdBy: row.createdBy,
    effectiveAt: row.effectiveAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    ...manualValueColumns(value),
  };
}
export async function readManualInputs(
  tx: DatabaseOrTransaction,
  request: ReportSourceRequest,
  companyId: number,
  remaining: number,
  checkpoint: () => void
) {
  const selection = request.manualInputs;
  if (!selection || !request.asOf) throw new ReportSourceError("INVALID_REQUEST", "Explicit manual inputs required");
  if (selection.entries.length > remaining) throw new ReportSourceError("SOURCE_LIMIT", "Manual input budget exceeded");
  const [template] = await tx
    .select({ id: reportTemplates.id })
    .from(reportTemplates)
    .where(
      and(
        eq(reportTemplates.companyId, companyId),
        eq(reportTemplates.id, selection.templateId),
        eq(reportTemplates.archived, false)
      )
    )
    .limit(1);
  if (!template) throw new ReportSourceError("MISSING_RECORD", "Manual input template unavailable");
  const cutoff = new Date(request.asOf + "T00:00:00Z");
  const rows: ReportSourceRow[] = [];
  for (const entry of [...selection.entries].sort((a, b) => a.key.localeCompare(b.key))) {
    checkpoint();
    const [row] = await tx
      .select()
      .from(reportManualInputHistory)
      .where(
        and(
          eq(reportManualInputHistory.companyId, companyId),
          eq(reportManualInputHistory.templateId, selection.templateId),
          eq(reportManualInputHistory.inputKey, entry.key),
          lte(reportManualInputHistory.effectiveAt, cutoff)
        )
      )
      .orderBy(desc(reportManualInputHistory.effectiveAt), desc(reportManualInputHistory.revision))
      .limit(1);
    rows.push(projectManualRevision(row, entry, cutoff, rows.length + 1));
  }
  return rows;
}
