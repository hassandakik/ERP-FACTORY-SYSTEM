import { useEffect, useRef, useState } from "react";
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
type Adapter = (input: BaselineComparisonCommand, file: File) => Promise<BaselineComparisonResult>;
export function OriginalComparisonPanel({
  run,
  compare,
  disabled,
}: {
  run: ReportGenerationResult;
  compare: Adapter;
  disabled: boolean;
}) {
  const [file, setFile] = useState<File | null>(null),
    [checks, setChecks] = useState<BaselineCheck[]>([]);
  const [originalSheet, setOriginalSheet] = useState(""),
    [originalCell, setOriginalCell] = useState(""),
    [generatedSheet, setGeneratedSheet] = useState(""),
    [generatedCell, setGeneratedCell] = useState("");
  const [unitKind, setUnitKind] = useState<"currency" | "quantity" | "scalar">("currency"),
    [unit, setUnit] = useState("USD"),
    [tolerance, setTolerance] = useState("0");
  const [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<BaselineComparisonResult | null>(null);
  const [json, setJson] = useState("");
  const alive = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function clearResult() {
    setConfirmed(false);
    setResult(null);
  }
  function parseChecks(items: unknown) {
    return baselineComparisonSchema.parse({
      runId: run.runId,
      reportingDate: run.reportingDate,
      timezone: run.timezone,
      confirmSameScopeAndBasis: true,
      checks: items,
    }).checks;
  }
  function add() {
    try {
      let i = 1;
      while (checks.some((c) => c.key === "check" + i)) i++;
      const check = {
        key: "check" + i,
        original: { sheet: originalSheet, address: originalCell.trim().toUpperCase() },
        generated: { sheet: generatedSheet, address: generatedCell.trim().toUpperCase() },
        unit:
          unitKind === "currency"
            ? { kind: unitKind, code: unit.toUpperCase() }
            : unitKind === "quantity"
              ? { kind: unitKind, label: unit }
              : { kind: unitKind },
        tolerance,
      };
      setChecks(parseChecks([...checks, check]));
      clearResult();
      setError("");
    } catch {
      setError("Invalid cell pair, duplicate mapping or tolerance.");
    }
  }
  async function submit() {
    if (disabled || locked.current || !file || !confirmed) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const command = baselineComparisonSchema.parse({
        runId: run.runId,
        reportingDate: run.reportingDate,
        timezone: run.timezone,
        confirmSameScopeAndBasis: confirmed,
        checks,
      });
      const response = await compare(command, file);
      if (
        response.artifactSha256 !== run.artifactSha256 ||
        response.runId !== run.runId ||
        response.checks.some((c, i) => c.key !== checks[i]?.key)
      )
        throw Error("Comparison scope mismatch");
      if (alive.current) setResult(response);
    } catch {
      if (alive.current) setError("Comparison unavailable. Check the workbook, permissions, period and mapping.");
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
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
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            clearResult();
          }}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            aria-label="Original worksheet"
            placeholder="Original sheet name"
            maxLength={31}
            value={originalSheet}
            onChange={(e) => setOriginalSheet(e.target.value)}
          />
          <Input
            aria-label="Original cell"
            placeholder="Original cell, e.g. B12"
            maxLength={10}
            value={originalCell}
            onChange={(e) => setOriginalCell(e.target.value)}
          />
          <Input
            aria-label="Generated worksheet"
            placeholder="Generated sheet name"
            maxLength={31}
            value={generatedSheet}
            onChange={(e) => setGeneratedSheet(e.target.value)}
          />
          <Input
            aria-label="Generated cell"
            placeholder="Generated cell"
            maxLength={10}
            value={generatedCell}
            onChange={(e) => setGeneratedCell(e.target.value)}
          />
          <select
            aria-label="Comparison unit"
            value={unitKind}
            className="rounded border bg-background p-2"
            onChange={(e) => {
              const v = e.target.value;
              if (v === "currency" || v === "quantity" || v === "scalar") setUnitKind(v);
            }}
          >
            <option value="currency">Currency</option>
            <option value="quantity">Quantity</option>
            <option value="scalar">Scalar</option>
          </select>
          {unitKind !== "scalar" && (
            <Input aria-label="Unit" value={unit} maxLength={50} onChange={(e) => setUnit(e.target.value)} />
          )}
          <Input
            aria-label="Absolute tolerance"
            value={tolerance}
            maxLength={12}
            onChange={(e) => setTolerance(e.target.value)}
          />
        </div>
        <Button type="button" variant="outline" disabled={checks.length >= 100} onClick={add}>
          Add comparison pair
        </Button>
        <details>
          <summary className="text-sm">Import explicit comparison pairs (JSON)</summary>
          <Textarea rows={6} value={json} onChange={(e) => setJson(e.target.value)} aria-label="Comparison pair JSON" />
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              try {
                setChecks(parseChecks(JSON.parse(json)));
                clearResult();
                setError("");
              } catch {
                setError("Invalid comparison pair JSON.");
              }
            }}
          >
            Replace pairs
          </Button>
        </details>
        {checks.map((c) => (
          <div key={c.key} className="flex flex-wrap items-center justify-between text-xs gap-2">
            <span>
              {c.original.sheet}!{c.original.address} → {c.generated.sheet}!{c.generated.address}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setChecks(checks.filter((v) => v.key !== c.key));
                clearResult();
              }}
            >
              Remove
            </Button>
          </div>
        ))}
        <label className="block text-sm">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm the
          original baseline uses the same reporting date ({run.reportingDate}), timezone ({run.timezone}), company
          scope, sign convention and units for every selected pair.
        </label>
        <Button type="button" disabled={!file || !checks.length || !confirmed} onClick={() => void submit()}>
          Compare original to generated XLSX
        </Button>
      </fieldset>
      {busy && <p role="status">Comparing…</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {result && (
        <div className="space-y-2 text-sm">
          <p role="status">
            {result.counts.match} matched · {result.counts.difference} different · {result.counts.unavailable}{" "}
            unavailable
          </p>
          <p className="text-xs">
            Selected-cell comparison only; not proof of full financial equivalence or approval to deliver.
          </p>
          <div className="overflow-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  {["Check", "Status", "Original", "Generated", "Difference"].map((h) => (
                    <th key={h} className="p-1">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.checks.map((c) => (
                  <tr className="border-t" key={c.key}>
                    <td>{c.key}</td>
                    <td>{c.state}</td>
                    <td>
                      {c.originalValue ?? c.originalState}
                      {c.originalWasFormula ? " (cached)" : ""}
                    </td>
                    <td>{c.generatedValue ?? c.generatedState}</td>
                    <td>{c.difference ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="break-all text-xs">Original SHA-256: {result.originalSha256}</p>
        </div>
      )}
    </section>
  );
}
