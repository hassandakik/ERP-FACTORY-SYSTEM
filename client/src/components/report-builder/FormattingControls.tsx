import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { worksheetFormattingSchema } from "@shared/reportBuilder/worksheetFormatting";
import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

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
  const { t } = useModuleTranslation(reportBuilderCatalog);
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
      <summary className="cursor-pointer text-sm font-medium">{t("report-builder.styleSamples")}</summary>
      <Textarea
        aria-label={t("report-builder.worksheetFormatting")}
        className="font-mono text-xs"
        rows={10}
        value={json}
        onChange={(e) => setJson(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <Button type="button" variant="outline" onClick={submit}>
        {t("report-builder.applyFormatting")}
      </Button>
    </details>
  );
}
