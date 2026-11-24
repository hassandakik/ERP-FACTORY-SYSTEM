import { describe, expect, it } from "vitest";
import { reportSourceRequestSchema } from "../shared/reportBuilder/dataSources";
import { appendManualInputSchema } from "../shared/reportBuilder/manualInputs";
import { buildStatementRows } from "../server/services/reportBuilder/statementRows";
import { projectManualRevision } from "../server/services/reportBuilder/manualInputSource";
import { normalizeSourceRequest } from "../server/services/reportBuilder/snapshotProvenance";
const statement = { source: "account-statement", companyIds: [1], accountKind: "ledger", recordIds: [9], from: "2026-11-01", asOf: "2026-11-24" };
const account = { companyId: 1, recordId: 9, kind: "ledger", name: "Synthetic", openingSideAssumed: false, opening: "-10.00", periodDebit: "3.00", periodCredit: "2.00", closing: "-9.00" };
const line = { entryId: 2, voucherId: 1, bookedDate: "2026-11-02", voucherNumber: "T", voucherType: null, description: null, narration: null, net: "3" };
const second = { ...line, entryId: 3, net: "-2" };
const templateId = "00000000-0000-4000-8000-000000000001";
const entry = { key: "budget", kind: "money" as const, currency: "USD" };
const selection = { source: "manual-inputs", companyIds: [1], asOf: "2026-11-24", manualInputs: { templateId, entries: [entry] } };
const date = (s: string) => new Date(s + "T00:00:00Z");
const revision = { companyId: 1, id: templateId, templateId, inputKey: "budget", revision: 2, value: { kind: "money", amount: "0", currency: "USD" }, currency: "USD", reason: "Reviewed", createdBy: "synthetic", effectiveAt: date("2026-11-01"), expiresAt: date("2026-12-01"), createdAt: date("2026-11-01") };
describe("statement and manual input sources", () => {
  it("requires one explicitly selected statement account", () => {
    expect(reportSourceRequestSchema.safeParse(statement).success).toBe(true);
    expect(reportSourceRequestSchema.safeParse({ ...statement, recordIds: [9,10] }).success).toBe(false);
    expect(reportSourceRequestSchema.safeParse({ ...statement, companyIds: [1,2] }).success).toBe(false);
  });
  it("sorts entries, retains opening and closing, and reconciles debit and credit", () => {
    const rows = buildStatementRows(account, [second,line], statement.from, statement.asOf);
    expect(rows.map(r=>r.runningBalance)).toEqual(["-10.00","-7.00","-9.00","-9.00"]);
    expect(rows.map(r=>r.rowKind)).toEqual(["opening","posted","posted","closing"]);
    expect(rows[1].entryId).toBe(2);
  });
  it("retains a zero-movement statement", () => {
    expect(buildStatementRows({ ...account, periodDebit: "0", periodCredit: "0", closing: "-10" }, [], null, statement.asOf)).toHaveLength(2);
  });
  it("blocks missing, duplicate, fractional-cent or unreconciled entries and assumed opening side", () => {
    for (const lines of [[line], [line,line,second], [{ ...line, net: "3.001" },second]]) expect(()=>buildStatementRows(account,lines,statement.from,statement.asOf)).toThrow();
    expect(()=>buildStatementRows({ ...account, openingSideAssumed: true },[line,second],statement.from,statement.asOf)).toThrow();
  });
  it("requires typed manual selection and fingerprints changes", () => {
    const parsed = reportSourceRequestSchema.parse(selection);
    expect(reportSourceRequestSchema.safeParse({ ...selection, manualInputs: { templateId, entries: [entry,entry] } }).success).toBe(false);
    expect(reportSourceRequestSchema.safeParse({ ...selection, from: "2026-11-01" }).success).toBe(false);
    expect(normalizeSourceRequest(parsed).manualInputs).toEqual(selection.manualInputs);
  });
  it("retains an approved zero and revision provenance", () => {
    expect(projectManualRevision(revision, entry, date("2026-11-24"), 1)).toMatchObject({ amount: "0", revision: 2, currency: "USD", revisionId: templateId });
  });
  it("rejects missing, expired, future and changed currency inputs", () => {
    expect(()=>projectManualRevision(undefined,entry,date("2026-11-24"),1)).toThrow();
    expect(()=>projectManualRevision(revision,entry,date("2026-12-01"),1)).toThrow();
    expect(()=>projectManualRevision(revision,entry,date("2026-10-31"),1)).toThrow();
    expect(()=>projectManualRevision(revision,{...entry,currency:"EUR"},date("2026-11-24"),1)).toThrow();
  });
  it("validates revision, reason and effective/expiry dates", () => {
    const input = { templateId, key: "budget", expectedRevision: 0, value: revision.value, effectiveDate: "2026-11-01", expiresDate: "2026-12-01", reason: "Reviewed" };
    expect(appendManualInputSchema.safeParse(input).success).toBe(true);
    expect(appendManualInputSchema.safeParse({...input, reason:" "}).success).toBe(false);
    expect(appendManualInputSchema.safeParse({...input, expiresDate:"2026-11-01"}).success).toBe(false);
  });
});
