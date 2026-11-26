import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  baselineComparisonSchema,
  type BaselineComparisonCommand,
  type BaselineComparisonResult,
  type BaselineCheck,
} from "@shared/reportBuilder/baselineCommands";
import type { ReportGenerationResult } from "@shared/reportBuilder/generationCommands";
import { usePanelWork } from "./reportPanelWork";
import {
  CheckDraftInputs,
  ComparisonResultView,
  INITIAL_CHECK_DRAFT,
  type CheckDraft,
} from "./OriginalComparisonParts";
type Adapter = (input: BaselineComparisonCommand, file: File) => Promise<BaselineComparisonResult>;
function draftUnit({ unitKind, unit }: CheckDraft) {
  if (unitKind === "currency") return { kind: unitKind, code: unit.toUpperCase() };
  return unitKind === "quantity" ? { kind: unitKind, label: unit } : { kind: unitKind };
}
function nextCheckKey(checks: BaselineCheck[]) {
  let i = 1;
  while (checks.some((c) => c.key === "check" + i)) i++;
  return "check" + i;
}
function checkFromDraft(key: string, draft: CheckDraft) {
  return {
    key,
    original: { sheet: draft.originalSheet, address: draft.originalCell.trim().toUpperCase() },
    generated: { sheet: draft.generatedSheet, address: draft.generatedCell.trim().toUpperCase() },
    unit: draftUnit(draft),
    tolerance: draft.tolerance,
  };
}
function comparisonScopeMismatch(
  response: BaselineComparisonResult,
  run: ReportGenerationResult,
  checks: BaselineCheck[]
) {
  return (
    response.artifactSha256 !== run.artifactSha256 ||
    response.runId !== run.runId ||
    response.checks.some((c, i) => c.key !== checks[i]?.key)
  );
}
function runScope(run: ReportGenerationResult) {
  return { runId: run.runId, reportingDate: run.reportingDate, timezone: run.timezone };
}
function ComparisonPairsJsonImport({ onReplace }: { onReplace: (json: string) => void }) {
  const [json, setJson] = useState("");
  return (
    <details>
      <summary className="text-sm">Import explicit comparison pairs (JSON)</summary>
      <Textarea rows={6} value={json} onChange={(e) => setJson(e.target.value)} aria-label="Comparison pair JSON" />
      <Button type="button" variant="outline" onClick={() => onReplace(json)}>
        Replace pairs
      </Button>
    </details>
  );
}
function ComparisonPairList({ checks, onRemove }: { checks: BaselineCheck[]; onRemove: (key: string) => void }) {
  return (
    <>
      {checks.map((c) => (
        <div key={c.key} className="flex flex-wrap items-center justify-between text-xs gap-2">
          <span>
            {c.original.sheet}!{c.original.address} → {c.generated.sheet}!{c.generated.address}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onRemove(c.key)}>
            Remove
          </Button>
        </div>
      ))}
    </>
  );
}
function useOriginalComparison(run: ReportGenerationResult, compare: Adapter, disabled: boolean) {
  const [file, setFile] = useState<File | null>(null),
    [checks, setChecks] = useState<BaselineCheck[]>([]);
  const [draft, setDraft] = useState<CheckDraft>(INITIAL_CHECK_DRAFT);
  const [confirmed, setConfirmed] = useState(false),
    [result, setResult] = useState<BaselineComparisonResult | null>(null);
  const work = usePanelWork(disabled, "Comparison unavailable. Check the workbook, permissions, period and mapping.");
  function clearResult() {
    setConfirmed(false);
    setResult(null);
  }
  function parseChecks(items: unknown) {
    return baselineComparisonSchema.parse({ ...runScope(run), confirmSameScopeAndBasis: true, checks: items }).checks;
  }
  function replaceChecks(build: () => BaselineCheck[], failure: string) {
    try {
      setChecks(build());
      clearResult();
      work.setError("");
    } catch {
      work.setError(failure);
    }
  }
  const add = () =>
    replaceChecks(
      () => parseChecks([...checks, checkFromDraft(nextCheckKey(checks), draft)]),
      "Invalid cell pair, duplicate mapping or tolerance."
    );
  const replaceFromJson = (json: string) =>
    replaceChecks(() => parseChecks(JSON.parse(json)), "Invalid comparison pair JSON.");
  const remove = (key: string) => {
    setChecks(checks.filter((v) => v.key !== key));
    clearResult();
  };
  const chooseFile = (next: File | null) => {
    setFile(next);
    clearResult();
  };
  async function submit() {
    if (!file || !confirmed) return;
    await work.run(async () => {
      setResult(null);
      const command = baselineComparisonSchema.parse({ ...runScope(run), confirmSameScopeAndBasis: confirmed, checks });
      const response = await compare(command, file);
      if (comparisonScopeMismatch(response, run, checks)) throw Error("Comparison scope mismatch");
      if (work.alive.current) setResult(response);
    });
  }
  return {
    file,
    checks,
    draft,
    setDraft,
    confirmed,
    setConfirmed,
    result,
    work,
    add,
    replaceFromJson,
    remove,
    chooseFile,
    submit,
  };
}
export function OriginalComparisonPanel({
  run,
  compare,
  disabled,
}: {
  run: ReportGenerationResult;
  compare: Adapter;
  disabled: boolean;
}) {
  const c = useOriginalComparison(run, compare, disabled);
  const { busy, error } = c.work;
  return (
    <section className="space-y-3 rounded border p-3">
      <h3 className="font-medium">Reconcile original Excel values</h3>
      <p className="text-sm text-muted-foreground">
        Compare selected numeric cells to the exact generated file. Original formulas are never executed; their stored
        results may be stale. Hidden cells, missing caches and errors are unavailable, not zero. The original upload and
        comparison values are not saved.
      </p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <Input
          type="file"
          accept=".xlsx"
          aria-label="Original baseline Excel workbook"
          onChange={(e) => c.chooseFile(e.target.files?.[0] ?? null)}
        />
        <CheckDraftInputs draft={c.draft} onChange={c.setDraft} />
        <Button type="button" variant="outline" disabled={c.checks.length >= 100} onClick={c.add}>
          Add comparison pair
        </Button>
        <ComparisonPairsJsonImport onReplace={c.replaceFromJson} />
        <ComparisonPairList checks={c.checks} onRemove={c.remove} />
        <label className="block text-sm">
          <input type="checkbox" checked={c.confirmed} onChange={(e) => c.setConfirmed(e.target.checked)} /> I confirm
          the original baseline uses the same reporting date ({run.reportingDate}), timezone ({run.timezone}), company
          scope, sign convention and units for every selected pair.
        </label>
        <Button type="button" disabled={!c.file || !c.checks.length || !c.confirmed} onClick={() => void c.submit()}>
          Compare original to generated XLSX
        </Button>
      </fieldset>
      {busy && <p role="status">Comparing…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {c.result && <ComparisonResultView result={c.result} />}
    </section>
  );
}
