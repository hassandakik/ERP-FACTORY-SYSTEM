import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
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
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [json, setJson] = useState("");
  return (
    <details>
      <summary className="text-sm">{t("report-builder.importExplicit")}</summary>
      <Textarea
        rows={6}
        value={json}
        onChange={(e) => setJson(e.target.value)}
        aria-label={t("report-builder.comparisonPairJson")}
      />
      <Button type="button" variant="outline" onClick={() => onReplace(json)}>
        {t("report-builder.replacePairs")}
      </Button>
    </details>
  );
}
function ComparisonPairList({ checks, onRemove }: { checks: BaselineCheck[]; onRemove: (key: string) => void }) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      {checks.map((c) => (
        <div key={c.key} className="flex flex-wrap items-center justify-between text-xs gap-2">
          <span>
            {c.original.sheet}!{c.original.address} → {c.generated.sheet}!{c.generated.address}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => onRemove(c.key)}>
            {t("report-builder.remove")}
          </Button>
        </div>
      ))}
    </>
  );
}
function useOriginalComparison(run: ReportGenerationResult, compare: Adapter, disabled: boolean) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [file, setFile] = useState<File | null>(null),
    [checks, setChecks] = useState<BaselineCheck[]>([]);
  const [draft, setDraft] = useState<CheckDraft>(INITIAL_CHECK_DRAFT);
  const [confirmed, setConfirmed] = useState(false),
    [result, setResult] = useState<BaselineComparisonResult | null>(null);
  const work = usePanelWork(disabled, t("report-builder.comparisonUnavailableCheckThe"));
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
      t("report-builder.invalidCellPairDuplicate")
    );
  const replaceFromJson = (json: string) =>
    replaceChecks(() => parseChecks(JSON.parse(json)), t("report-builder.invalidComparisonPairJson"));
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
      if (comparisonScopeMismatch(response, run, checks)) throw Error(t("report-builder.comparisonScopeMismatch"));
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
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  const c = useOriginalComparison(run, compare, disabled);
  const { busy, error } = c.work;
  return (
    <section className="space-y-3 rounded border p-3">
      <h3 className="font-medium">{t("report-builder.reconcileOriginal")}</h3>
      <p className="text-sm text-muted-foreground">{t("report-builder.compareSelected")}</p>
      <fieldset disabled={disabled || busy} className="space-y-2">
        <Input
          type="file"
          accept=".xlsx"
          aria-label={t("report-builder.originalBaseline")}
          onChange={(e) => c.chooseFile(e.target.files?.[0] ?? null)}
        />
        <CheckDraftInputs draft={c.draft} onChange={c.setDraft} />
        <Button type="button" variant="outline" disabled={c.checks.length >= 100} onClick={c.add}>
          {t("report-builder.addComparisonPair")}
        </Button>
        <ComparisonPairsJsonImport onReplace={c.replaceFromJson} />
        <ComparisonPairList checks={c.checks} onRemove={c.remove} />
        <label className="block text-sm">
          <input type="checkbox" checked={c.confirmed} onChange={(e) => c.setConfirmed(e.target.checked)} />{" "}
          {tNode("report-builder.iConfirmOriginal", { reportingDate: run.reportingDate, timezone: run.timezone })}
        </label>
        <Button type="button" disabled={!c.file || !c.checks.length || !c.confirmed} onClick={() => void c.submit()}>
          {t("report-builder.compareOriginal")}
        </Button>
      </fieldset>
      {busy && <p role="status">{t("report-builder.comparing")}</p>}
      {error && (
        <ErrorText role="alert" className="text-destructive">
          {error}
        </ErrorText>
      )}
      {c.result && <ComparisonResultView result={c.result} />}
    </section>
  );
}
