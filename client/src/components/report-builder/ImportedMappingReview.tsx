import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateDefinition, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import { importReviewReady, missingImportSamples } from "@shared/reportBuilder/importReview";
import type { EditorCommand } from "./editorModel";
import { confirmAction } from "@/components/ConfirmHost";
import {
  buildImportedFormatting,
  initialStyleSampleDraft,
  isGridSection,
  sectionOutputWidth,
  type StyleSampleDraft,
} from "./importedStyleSample";
interface Props {
  definition: TemplateDefinition;
  sheet: TemplateWorksheet;
  sectionKey: string | null;
  disabled: boolean;
  apply: (c: EditorCommand) => boolean;
}
type TextField = Exclude<keyof StyleSampleDraft, "flatten" | "defaults">;
type FlagField = "flatten" | "defaults";
interface DraftEditing {
  draft: StyleSampleDraft;
  setText: (field: TextField, value: string) => void;
  setFlag: (field: FlagField, value: boolean) => void;
}
function DraftTextInput({ editing, field, label }: { editing: DraftEditing; field: TextField; label: string }) {
  return (
    <label>
      {label}
      <Input value={editing.draft[field]} onChange={(e) => editing.setText(field, e.target.value)} />
    </label>
  );
}
function DraftFlag({ editing, field, label }: { editing: DraftEditing; field: FlagField; label: string }) {
  return (
    <label className="block">
      <input
        type="checkbox"
        checked={editing.draft[field]}
        onChange={(e) => editing.setFlag(field, e.target.checked)}
      />{" "}
      {label}
    </label>
  );
}
function SampleRowInputs({ editing, grid }: { editing: DraftEditing; grid: boolean }) {
  if (!grid) return <DraftTextInput editing={editing} field="label" label="Label or formula sample row" />;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <DraftTextInput editing={editing} field="header" label="Header row" />
      <DraftTextInput editing={editing} field="detail" label="Repeating detail rows (comma separated)" />
      <DraftTextInput editing={editing} field="footer" label="Footer row" />
      <DraftTextInput editing={editing} field="empty" label="Empty row (optional)" />
    </div>
  );
}
function SampleSourceInputs({ editing, width }: { editing: DraftEditing; width: number }) {
  const { draft, setText } = editing;
  return (
    <>
      <label>
        Original worksheet name
        <Input value={draft.sourceSheet} maxLength={31} onChange={(e) => setText("sourceSheet", e.target.value)} />
      </label>
      <label>
        First original column number
        <NumericInput
          min={1}
          max={512}
          value={draft.sourceColumn}
          onChange={(e) => setText("sourceColumn", e.target.value)}
        />
      </label>
      <label>
        Optional original column numbers, in output order ({width} required)
        <Input value={draft.columns} onChange={(e) => setText("columns", e.target.value)} />
      </label>
    </>
  );
}
function CompleteReviewControl({ definition, apply }: Pick<Props, "definition" | "apply">) {
  return (
    <>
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
    </>
  );
}
/** Every edit to the sample invalidates the reviewer's acknowledgement. */
function useStyleSampleDraft(sheet: TemplateWorksheet, sectionKey: string | null) {
  const [draft, setDraft] = useState(() => initialStyleSampleDraft(sheet, sectionKey));
  const [reviewed, setReviewed] = useState(false);
  const editing: DraftEditing = {
    draft,
    setText: (field, value) => {
      setDraft((d) => ({ ...d, [field]: value }));
      setReviewed(false);
    },
    setFlag: (field, value) => {
      setDraft((d) => ({ ...d, [field]: value }));
      setReviewed(false);
    },
  };
  return { editing, reviewed, setReviewed };
}
export function ImportedMappingReview({ definition, sheet, sectionKey, disabled, apply }: Props) {
  const section = sheet.sections.find((s) => s.key === sectionKey);
  const { editing, reviewed, setReviewed } = useStyleSampleDraft(sheet, sectionKey);
  const [error, setError] = useState("");
  function save() {
    if (!section || section.kind === "pending" || !reviewed) return;
    try {
      const formatting = buildImportedFormatting({ sheet, section, draft: editing.draft });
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
          <SampleSourceInputs editing={editing} width={sectionOutputWidth(section)} />
          <SampleRowInputs editing={editing} grid={isGridSection(section)} />
          <DraftFlag
            editing={editing}
            field="flatten"
            label="Explicitly flatten incompatible source merges into the new layout"
          />
          <DraftFlag
            editing={editing}
            field="defaults"
            label="Allow default style where original sample has no style"
          />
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
      <CompleteReviewControl definition={definition} apply={apply} />
    </fieldset>
  );
}
