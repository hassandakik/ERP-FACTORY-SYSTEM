import { Input } from "@/components/ui/input";
import type { BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
import { DataTable } from "@/components/ui/data-table";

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
        <DataTable
          rows={result.checks}
          rowKey={(check) => check.key}
          mobileLayout="scroll"
          density="compact"
          className="text-xs"
          columns={[
            { id: "check", header: t("report-builder.check"), cell: (check) => check.key },
            { id: "status", header: t("report-builder.status"), cell: (check) => check.state },
            {
              id: "original",
              header: t("report-builder.original"),
              cell: (check) => (
                <>
                  {check.originalValue ?? check.originalState}
                  {check.originalWasFormula ? ` ${t("report-builder.cached")}` : ""}
                </>
              ),
            },
            {
              id: "generated",
              header: t("report-builder.generated"),
              cell: (check) => check.generatedValue ?? check.generatedState,
            },
            { id: "difference", header: t("report-builder.difference"), cell: (check) => check.difference ?? "—" },
          ]}
        />
      </div>
      <p className="break-all text-xs">
        {tNode("report-builder.originalSha256", { originalSha256: result.originalSha256 })}
      </p>
    </div>
  );
}
