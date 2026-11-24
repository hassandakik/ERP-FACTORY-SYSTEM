import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { worksheetFormattingSchema } from "@shared/reportBuilder/worksheetFormatting";
import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
interface Props {
  sheet: TemplateWorksheet;
  sectionKey: string | null;
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
}
export function FormattingEditor({ sheet, sectionKey, disabled, apply }: Props) {
  const existing = sheet.formatting?.overrides.find(
    (v) => v.sectionKey === sectionKey && v.role === "all" && v.field === undefined
  )?.style;
  const [fill, setFill] = useState(existing?.fill ?? "#FFFFFF");
  const [fontColor, setFontColor] = useState(existing?.fontColor ?? "#000000");
  const [bold, setBold] = useState(existing?.bold ?? false);
  const [changeFill, setChangeFill] = useState(false);
  const [changeFont, setChangeFont] = useState(false);
  const [changeBold, setChangeBold] = useState(false);
  const [json, setJson] = useState(JSON.stringify(sheet.formatting ?? worksheetFormattingSchema.parse({}), null, 2));
  const [error, setError] = useState("");
  const style = () => {
    if (!sectionKey) return;
    const current = sheet.formatting ?? worksheetFormattingSchema.parse({});
    apply({
      kind: "set-formatting",
      sheetKey: sheet.key,
      formatting: {
        ...current,
        overrides: [
          ...current.overrides.filter((v) => v.sectionKey !== sectionKey || v.role !== "all" || v.field !== undefined),
          {
            sectionKey,
            role: "all",
            style: {
              ...existing,
              ...(changeFill ? { fill } : {}),
              ...(changeFont ? { fontColor } : {}),
              ...(changeBold ? { bold } : {}),
            },
          },
        ],
      },
    });
  };
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-md border p-3">
      <legend className="px-1 font-medium">Formatting</legend>
      <p className="text-xs text-muted-foreground">
        Original style samples are retained unless explicitly edited. Quick style sets the selected section's colors and
        bold override.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm">
          Fill{" "}
          <input
            aria-label="Override fill"
            type="checkbox"
            checked={changeFill}
            onChange={(e) => setChangeFill(e.target.checked)}
          />{" "}
          <input
            aria-label="Fill color"
            type="color"
            disabled={!changeFill}
            value={fill}
            onChange={(e) => setFill(e.target.value)}
          />
        </label>
        <label className="text-sm">
          Text{" "}
          <input
            aria-label="Override text color"
            type="checkbox"
            checked={changeFont}
            onChange={(e) => setChangeFont(e.target.checked)}
          />{" "}
          <input
            aria-label="Text color"
            type="color"
            disabled={!changeFont}
            value={fontColor}
            onChange={(e) => setFontColor(e.target.value)}
          />
        </label>
        <label className="text-sm">
          <input type="checkbox" checked={changeBold} onChange={(e) => setChangeBold(e.target.checked)} /> Override bold
        </label>
        <label className="text-sm">
          <input type="checkbox" disabled={!changeBold} checked={bold} onChange={(e) => setBold(e.target.checked)} />{" "}
          Bold
        </label>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={!sectionKey || !(changeFill || changeFont || changeBold)}
        onClick={style}
      >
        Apply section style
      </Button>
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
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              const value: unknown = JSON.parse(json);
              if (apply({ kind: "set-formatting", sheetKey: sheet.key, formatting: value })) setError("");
            } catch {
              setError("Invalid formatting JSON.");
            }
          }}
        >
          Apply formatting
        </Button>
      </details>
    </fieldset>
  );
}
