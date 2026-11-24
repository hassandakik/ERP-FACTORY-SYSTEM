import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
interface Props {
  sheet: TemplateWorksheet;
  section: TemplateSection;
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
}
export function SectionEditor({ sheet, section, disabled, apply }: Props) {
  const [row, setRow] = useState(String(section.anchor.row));
  const [column, setColumn] = useState(String(section.anchor.column));
  const [text, setText] = useState(
    section.kind === "label" ? section.text : section.kind === "pending" ? section.label : ""
  );
  const [span, setSpan] = useState(section.kind === "label" ? String(section.span) : "1");
  const [relative, setRelative] = useState(section.placement?.relativeTo ?? "");
  const [direction, setDirection] = useState<"below" | "right">(section.placement?.direction ?? "below");
  const [gap, setGap] = useState(String(section.placement?.gap ?? 1));
  const [json, setJson] = useState(JSON.stringify(section, null, 2));
  const [error, setError] = useState("");
  const update = () => {
    const placement = relative ? { relativeTo: relative, direction, gap: Number(gap) } : undefined;
    const next = {
      ...section,
      anchor: { row: Number(row), column: Number(column) },
      placement,
      ...(section.kind === "label" ? { text, span: Number(span) } : section.kind === "pending" ? { label: text } : {}),
    };
    apply({ kind: "put-section", sheetKey: sheet.key, section: next });
  };
  const advanced = () => {
    try {
      const value: unknown = JSON.parse(json);
      if (!value || typeof value !== "object" || !("key" in value) || value.key !== section.key)
        throw new Error("Section key cannot change");
      if (apply({ kind: "put-section", sheetKey: sheet.key, section: value })) setError("");
    } catch {
      setError("Invalid configuration JSON or changed section key.");
    }
  };
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-md border p-3">
      <legend className="px-1 font-medium">
        {section.key} · {section.kind}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">
          Anchor row
          <Input type="number" min={1} max={50000} value={row} onChange={(e) => setRow(e.target.value)} />
        </label>
        <label className="text-sm">
          Anchor column
          <Input type="number" min={1} max={512} value={column} onChange={(e) => setColumn(e.target.value)} />
        </label>
      </div>
      <label className="block text-sm">
        Placement
        <select
          className="mt-1 w-full rounded border bg-background p-2"
          value={relative}
          onChange={(e) => setRelative(e.target.value)}
        >
          <option value="">Fixed anchor</option>
          {sheet.sections
            .filter((s) => s.key !== section.key)
            .map((s) => (
              <option key={s.key} value={s.key}>
                {s.key}
              </option>
            ))}
        </select>
      </label>
      {relative && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            Direction
            <select
              className="w-full rounded border bg-background p-2"
              value={direction}
              onChange={(e) => setDirection(e.target.value === "right" ? "right" : "below")}
            >
              <option value="below">Below</option>
              <option value="right">Right</option>
            </select>
          </label>
          <label className="text-sm">
            Gap
            <Input type="number" min={0} max={100} value={gap} onChange={(e) => setGap(e.target.value)} />
          </label>
        </div>
      )}
      {(section.kind === "label" || section.kind === "pending") && (
        <label className="block text-sm">
          Text
          <Input
            value={text}
            maxLength={section.kind === "label" ? 500 : 200}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}
      {section.kind === "label" && (
        <label className="block text-sm">
          Merged column span
          <Input type="number" min={1} max={256} value={span} onChange={(e) => setSpan(e.target.value)} />
        </label>
      )}
      <Button type="button" onClick={update}>
        Apply placement and text
      </Button>
      <details className="space-y-2">
        <summary className="cursor-pointer text-sm font-medium">Advanced typed section configuration</summary>
        <p className="text-xs text-muted-foreground">
          Edit typed bindings, columns, formulas and component settings. No raw Excel formulas or code are executed.
        </p>
        <Textarea
          aria-label="Section configuration"
          className="font-mono text-xs"
          rows={12}
          value={json}
          onChange={(e) => setJson(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="button" variant="outline" onClick={advanced}>
          Apply configuration
        </Button>
      </details>
    </fieldset>
  );
}
