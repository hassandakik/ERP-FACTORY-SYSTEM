import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { worksheetFormattingSchema } from "@shared/reportBuilder/worksheetFormatting";
import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";

interface ColorOverrideProps {
  label: string;
  overrideLabel: string;
  colorLabel: string;
  enabled: boolean;
  onEnabled: (enabled: boolean) => void;
  color: string;
  onColor: (color: string) => void;
}
export function ColorOverride({
  label,
  overrideLabel,
  colorLabel,
  enabled,
  onEnabled,
  color,
  onColor,
}: ColorOverrideProps) {
  return (
    <label className="text-sm">
      {label}{" "}
      <input
        aria-label={overrideLabel}
        type="checkbox"
        checked={enabled}
        onChange={(e) => onEnabled(e.target.checked)}
      />{" "}
      <input
        aria-label={colorLabel}
        type="color"
        disabled={!enabled}
        value={color}
        onChange={(e) => onColor(e.target.value)}
      />
    </label>
  );
}

interface FormattingJsonProps {
  sheet: TemplateWorksheet;
  apply: (command: EditorCommand) => boolean;
}
/** Raw typed worksheet formatting configuration (style samples, dimensions and automatic rules). */
export function FormattingJsonEditor({ sheet, apply }: FormattingJsonProps) {
  const [json, setJson] = useState(JSON.stringify(sheet.formatting ?? worksheetFormattingSchema.parse({}), null, 2));
  const [error, setError] = useState("");
  const submit = () => {
    try {
      const value: unknown = JSON.parse(json);
      if (apply({ kind: "set-formatting", sheetKey: sheet.key, formatting: value })) setError("");
    } catch {
      setError("Invalid formatting JSON.");
    }
  };
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium">Style samples, dimensions and automatic rules</summary>
      <Textarea
        aria-label="Worksheet formatting configuration"
        className="font-mono text-xs"
        rows={10}
        value={json}
        onChange={(e) => setJson(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="button" variant="outline" onClick={submit}>
        Apply formatting
      </Button>
    </details>
  );
}
