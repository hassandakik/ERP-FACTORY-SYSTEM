import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
import {
  AdvancedSectionConfig,
  PlacementFields,
  SectionTextFields,
  type PlacementDirection,
} from "./SectionEditorFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
interface Props {
  sheet: TemplateWorksheet;
  section: TemplateSection;
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
}
function initialText(section: TemplateSection): string {
  if (section.kind === "label") return section.text;
  return section.kind === "pending" ? section.label : "";
}
function textPatch(section: TemplateSection, text: string, span: string) {
  if (section.kind === "label") return { text, span: Number(span) };
  return section.kind === "pending" ? { label: text } : {};
}
export function SectionEditor({ sheet, section, disabled, apply }: Props) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [row, setRow] = useState(String(section.anchor.row));
  const [column, setColumn] = useState(String(section.anchor.column));
  const [text, setText] = useState(initialText(section));
  const [span, setSpan] = useState(section.kind === "label" ? String(section.span) : "1");
  const [relative, setRelative] = useState(section.placement?.relativeTo ?? "");
  const [direction, setDirection] = useState<PlacementDirection>(section.placement?.direction ?? "below");
  const [gap, setGap] = useState(String(section.placement?.gap ?? 1));
  const update = () => {
    const placement = relative ? { relativeTo: relative, direction, gap: Number(gap) } : undefined;
    const next = {
      ...section,
      anchor: { row: Number(row), column: Number(column) },
      placement,
      ...textPatch(section, text, span),
    };
    apply({ kind: "put-section", sheetKey: sheet.key, section: next });
  };
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-md border p-3">
      <legend className="px-1 font-medium">
        {section.key} · {section.kind}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">
          {t("report-builder.anchorRow")}
          <NumericInput min={1} max={50000} value={row} onChange={(e) => setRow(e.target.value)} />
        </label>
        <label className="text-sm">
          {t("report-builder.anchorColumn")}
          <NumericInput min={1} max={512} value={column} onChange={(e) => setColumn(e.target.value)} />
        </label>
      </div>
      <PlacementFields
        sheet={sheet}
        sectionKey={section.key}
        relative={relative}
        onRelative={setRelative}
        direction={direction}
        onDirection={setDirection}
        gap={gap}
        onGap={setGap}
      />
      <SectionTextFields kind={section.kind} text={text} onText={setText} span={span} onSpan={setSpan} />
      <Button type="button" onClick={update}>
        {t("report-builder.applyPlacementText")}
      </Button>
      <AdvancedSectionConfig sheet={sheet} section={section} apply={apply} />
    </fieldset>
  );
}
