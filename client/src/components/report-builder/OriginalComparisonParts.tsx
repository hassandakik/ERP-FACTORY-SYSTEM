import { Input } from "@/components/ui/input";
import type { BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";

export interface CheckDraft {
  originalSheet: string;
  originalCell: string;
  generatedSheet: string;
  generatedCell: string;
  unitKind: "currency" | "quantity" | "scalar";
  unit: string;
  tolerance: string;
}

export const INITIAL_CHECK_DRAFT: CheckDraft = {
  originalSheet: "",
  originalCell: "",
  generatedSheet: "",
  generatedCell: "",
  unitKind: "currency",
  unit: "USD",
  tolerance: "0",
};

type DraftUpdate = (update: (draft: CheckDraft) => CheckDraft) => void;

export function CheckDraftInputs({ draft, onChange }: { draft: CheckDraft; onChange: DraftUpdate }) {
  const set = (field: Exclude<keyof CheckDraft, "unitKind">) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    onChange((d) => ({ ...d, [field]: value }));
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Input
        aria-label="Original worksheet"
        placeholder="Original sheet name"
        maxLength={31}
        value={draft.originalSheet}
        onChange={set("originalSheet")}
      />
      <Input
        aria-label="Original cell"
        placeholder="Original cell, e.g. B12"
        maxLength={10}
        value={draft.originalCell}
        onChange={set("originalCell")}
      />
      <Input
        aria-label="Generated worksheet"
        placeholder="Generated sheet name"
        maxLength={31}
        value={draft.generatedSheet}
        onChange={set("generatedSheet")}
      />
      <Input
        aria-label="Generated cell"
        placeholder="Generated cell"
        maxLength={10}
        value={draft.generatedCell}
        onChange={set("generatedCell")}
      />
      <select
        aria-label="Comparison unit"
        value={draft.unitKind}
        className="rounded border bg-background p-2"
        onChange={(e) => {
          const v = e.target.value;
          if (v === "currency" || v === "quantity" || v === "scalar") onChange((d) => ({ ...d, unitKind: v }));
        }}
      >
        <option value="currency">Currency</option>
        <option value="quantity">Quantity</option>
        <option value="scalar">Scalar</option>
      </select>
      {draft.unitKind !== "scalar" && (
        <Input aria-label="Unit" value={draft.unit} maxLength={50} onChange={set("unit")} />
      )}
      <Input aria-label="Absolute tolerance" value={draft.tolerance} maxLength={12} onChange={set("tolerance")} />
    </div>
  );
}

export function ComparisonResultView({ result }: { result: BaselineComparisonResult }) {
  return (
    <div className="space-y-2 text-sm">
      <p role="status">
        {result.counts.match} matched · {result.counts.difference} different · {result.counts.unavailable} unavailable
      </p>
      <p className="text-xs">
        Selected-cell comparison only; not proof of full financial equivalence or approval to deliver.
      </p>
      <div className="overflow-auto">
        <table className="w-full text-start text-xs">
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
  );
}
