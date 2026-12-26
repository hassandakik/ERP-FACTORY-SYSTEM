import { Input } from "@/components/ui/input";
import type { BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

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
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const set = (field: Exclude<keyof CheckDraft, "unitKind">) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    onChange((d) => ({ ...d, [field]: value }));
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Input
        aria-label={t("report-builder.originalWorksheetLabel")}
        placeholder={t("report-builder.originalSheetName")}
        maxLength={31}
        value={draft.originalSheet}
        onChange={set("originalSheet")}
      />
      <Input
        aria-label={t("report-builder.originalCell")}
        placeholder={t("report-builder.originalCellEG")}
        maxLength={10}
        value={draft.originalCell}
        onChange={set("originalCell")}
      />
      <Input
        aria-label={t("report-builder.generatedWorksheet")}
        placeholder={t("report-builder.generatedSheetName")}
        maxLength={31}
        value={draft.generatedSheet}
        onChange={set("generatedSheet")}
      />
      <Input
        aria-label={t("report-builder.generatedCell")}
        placeholder={t("report-builder.generatedCell")}
        maxLength={10}
        value={draft.generatedCell}
        onChange={set("generatedCell")}
      />
      <select
        aria-label={t("report-builder.comparisonUnit")}
        value={draft.unitKind}
        className="rounded border bg-background p-2"
        onChange={(e) => {
          const v = e.target.value;
          if (v === "currency" || v === "quantity" || v === "scalar") onChange((d) => ({ ...d, unitKind: v }));
        }}
      >
        <option value="currency">{t("report-builder.currency")}</option>
        <option value="quantity">{t("report-builder.quantity")}</option>
        <option value="scalar">{t("report-builder.scalar")}</option>
      </select>
      {draft.unitKind !== "scalar" && (
        <Input aria-label={t("report-builder.unit")} value={draft.unit} maxLength={50} onChange={set("unit")} />
      )}
      <Input
        aria-label={t("report-builder.absoluteTolerance")}
        value={draft.tolerance}
        maxLength={12}
        onChange={set("tolerance")}
      />
    </div>
  );
}

export function ComparisonResultView({ result }: { result: BaselineComparisonResult }) {
  const { t, tNode } = useModuleTranslation(reportBuilderCatalog);
  return (
    <div className="space-y-2 text-sm">
      <p role="status">
        {tNode("report-builder.matchedDifferent", {
          match: result.counts.match,
          difference: result.counts.difference,
          unavailable: result.counts.unavailable,
        })}
      </p>
      <p className="text-xs">{t("report-builder.selectedCell")}</p>
      <div className="overflow-auto">
        <table className="w-full text-start text-xs">
          <thead>
            <tr>
              {[
                t("report-builder.check"),
                t("report-builder.status"),
                t("report-builder.original"),
                t("report-builder.generated"),
                t("report-builder.difference"),
              ].map((h) => (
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
                  {c.originalWasFormula ? ` ${t("report-builder.cached")}` : ""}
                </td>
                <td>{c.generatedValue ?? c.generatedState}</td>
                <td>{c.difference ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="break-all text-xs">
        {tNode("report-builder.originalSha256", { originalSha256: result.originalSha256 })}
      </p>
    </div>
  );
}
