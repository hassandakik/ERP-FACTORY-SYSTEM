import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TemplateDefinition, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { worksheetFormattingSchema, type ImportedStyleSample } from "@shared/reportBuilder/worksheetFormatting";
import { importReviewReady, missingImportSamples, validateStyleSampleWidth } from "@shared/reportBuilder/importReview";
import type { EditorCommand } from "./editorModel";
import { confirmAction } from "@/components/ConfirmHost";
interface Props {
  definition: TemplateDefinition;
  sheet: TemplateWorksheet;
  sectionKey: string | null;
  disabled: boolean;
  apply: (c: EditorCommand) => boolean;
}
export function ImportedMappingReview({ definition, sheet, sectionKey, disabled, apply }: Props) {
  const section = sheet.sections.find((s) => s.key === sectionKey);
  const current = sheet.formatting?.imported;
  const prior = current?.samples.find((s) => s.sectionKey === sectionKey);
  const [sourceSheet, setSourceSheet] = useState(current?.sourceSheet ?? sheet.name);
  const [sourceColumn, setSourceColumn] = useState(String(prior?.sourceColumn ?? 1));
  const [columns, setColumns] = useState(prior?.sourceColumns?.join(",") ?? "");
  const [label, setLabel] = useState(String(prior?.labelRow ?? ""));
  const [header, setHeader] = useState(String(prior?.headerRow ?? ""));
  const [detail, setDetail] = useState(prior?.detailRows?.join(",") ?? "");
  const [footer, setFooter] = useState(String(prior?.footerRow ?? ""));
  const [empty, setEmpty] = useState(String(prior?.emptyRow ?? ""));
  const [flatten, setFlatten] = useState(prior?.flattenSourceMerges ?? false);
  const [defaults, setDefaults] = useState(prior?.allowDefaultStyle ?? false);
  const [reviewed, setReviewed] = useState(false),
    [error, setError] = useState("");
  const grid = section?.kind === "table" || section?.kind === "financial";
  const width =
    section?.kind === "table"
      ? section.columns.length
      : section?.kind === "financial"
        ? section.financial.columns.length
        : section?.kind === "label"
          ? section.span
          : 1;
  const row = (value: string) => (value.trim() ? Number(value) : undefined);
  function save() {
    if (!section || section.kind === "pending" || !reviewed) return;
    try {
      const sample: ImportedStyleSample = {
        sectionKey: section.key,
        sourceColumn: Number(sourceColumn),
        ...(columns.trim() ? { sourceColumns: columns.split(",").map(Number) } : {}),
        labelRow: grid ? undefined : row(label),
        headerRow: grid ? row(header) : undefined,
        detailRows: grid && detail.trim() ? detail.split(",").map(Number) : undefined,
        footerRow: grid ? row(footer) : undefined,
        emptyRow: grid ? row(empty) : undefined,
        flattenSourceMerges: flatten,
        allowDefaultStyle: defaults,
      };
      if (!validateStyleSampleWidth(sample, width)) throw Error("Source column mapping must match output width");
      if (
        grid
          ? !sample.headerRow ||
            !sample.detailRows?.length ||
            (((section.kind === "table" && section.totals.length) ||
              (section.kind === "financial" && section.financial.grandTotal)) &&
              !sample.footerRow)
          : !sample.labelRow
      )
        throw Error("Complete the required sample rows");
      if (current && current.sourceSheet !== sourceSheet && current.samples.some((s) => s.sectionKey !== section.key))
        throw Error("Changing the source sheet requires reviewing all samples in advanced formatting");
      const formatting = worksheetFormattingSchema.parse({
        ...sheet.formatting,
        imported: {
          sourceSheet,
          reviewedOmissions: true,
          preserveSheetSettings: current?.preserveSheetSettings ?? true,
          samples: [...(current?.samples ?? []).filter((s) => s.sectionKey !== section.key), sample],
        },
      });
      if (apply({ kind: "set-formatting", sheetKey: sheet.key, formatting })) setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid source style sample");
    }
  }
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded border p-3">
      <legend className="px-1 font-medium">Original Excel mapping review</legend>
      <p className="text-sm">
        Map each visible worksheet's sections, rebuild formulas from typed sources, and explicitly review original
        formatting. Hidden worksheets and original values are not imported into the generated report.
      </p>
      <div className="max-h-40 overflow-auto text-sm">
        {definition.worksheets.map((s) => (
          <p key={s.key}>
            {s.name}: {missingImportSamples(s).length} section(s) awaiting mapping or style review
          </p>
        ))}
      </div>
      {section && section.kind !== "pending" && (
        <>
          <label>
            Original worksheet name
            <Input
              value={sourceSheet}
              maxLength={31}
              onChange={(e) => {
                setSourceSheet(e.target.value);
                setReviewed(false);
              }}
            />
          </label>
          <label>
            First original column number
            <Input
              type="number"
              min={1}
              max={512}
              value={sourceColumn}
              onChange={(e) => {
                setSourceColumn(e.target.value);
                setReviewed(false);
              }}
            />
          </label>
          <label>
            Optional original column numbers, in output order ({width} required)
            <Input
              value={columns}
              onChange={(e) => {
                setColumns(e.target.value);
                setReviewed(false);
                setReviewed(false);
              }}
            />
          </label>
          {grid ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <label>
                Header row
                <Input
                  value={header}
                  onChange={(e) => {
                    setHeader(e.target.value);
                    setReviewed(false);
                  }}
                />
              </label>
              <label>
                Repeating detail rows (comma separated)
                <Input
                  value={detail}
                  onChange={(e) => {
                    setDetail(e.target.value);
                    setReviewed(false);
                  }}
                />
              </label>
              <label>
                Footer row
                <Input
                  value={footer}
                  onChange={(e) => {
                    setFooter(e.target.value);
                    setReviewed(false);
                  }}
                />
              </label>
              <label>
                Empty row (optional)
                <Input
                  value={empty}
                  onChange={(e) => {
                    setEmpty(e.target.value);
                    setReviewed(false);
                  }}
                />
              </label>
            </div>
          ) : (
            <label>
              Label or formula sample row
              <Input
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setReviewed(false);
                }}
              />
            </label>
          )}
          <label className="block">
            <input
              type="checkbox"
              checked={flatten}
              onChange={(e) => {
                setFlatten(e.target.checked);
                setReviewed(false);
              }}
            />{" "}
            Explicitly flatten incompatible source merges into the new layout
          </label>
          <label className="block">
            <input
              type="checkbox"
              checked={defaults}
              onChange={(e) => {
                setDefaults(e.target.checked);
                setReviewed(false);
              }}
            />{" "}
            Allow default style where original sample has no style
          </label>
          <label className="block">
            <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I reviewed
            omitted formulas, rules, hidden rows, objects and layout changes for this section.
          </label>
          <Button type="button" variant="outline" disabled={!reviewed} onClick={save}>
            Save original style sample
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button
        type="button"
        disabled={!importReviewReady(definition) || definition.importReview === "reviewed"}
        onClick={() => {
          void confirmAction({
            title: "Complete mapping review?",
            description: "Confirm all visible worksheet mappings and omitted features have been reviewed.",
          }).then((ok) => {
            if (ok) apply({ kind: "complete-import-review" });
          });
        }}
      >
        Complete mapping review
      </Button>
      {definition.importReview === "reviewed" && (
        <p role="status">Mapping reviewed. Save and generate a validated preview before publication.</p>
      )}
    </fieldset>
  );
}
