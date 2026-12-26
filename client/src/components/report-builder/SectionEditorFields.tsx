import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Textarea } from "@/components/ui/textarea";
import type { TemplateSection, TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

export type PlacementDirection = "below" | "right";
interface PlacementProps {
  sheet: TemplateWorksheet;
  sectionKey: string;
  relative: string;
  onRelative: (value: string) => void;
  direction: PlacementDirection;
  onDirection: (value: PlacementDirection) => void;
  gap: string;
  onGap: (value: string) => void;
}
export function PlacementFields({
  sheet,
  sectionKey,
  relative,
  onRelative,
  direction,
  onDirection,
  gap,
  onGap,
}: PlacementProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      <label className="block text-sm">
        {t("report-builder.placement")}
        <select
          className="mt-1 w-full rounded border bg-background p-2"
          value={relative}
          onChange={(e) => onRelative(e.target.value)}
        >
          <option value="">{t("report-builder.fixedAnchor")}</option>
          {sheet.sections
            .filter((s) => s.key !== sectionKey)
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
            {t("report-builder.direction")}
            <select
              className="w-full rounded border bg-background p-2"
              value={direction}
              onChange={(e) => onDirection(e.target.value === "right" ? "right" : "below")}
            >
              <option value="below">{t("report-builder.below")}</option>
              <option value="right">{t("report-builder.right")}</option>
            </select>
          </label>
          <label className="text-sm">
            {t("report-builder.gap")}
            <NumericInput min={0} max={100} value={gap} onChange={(e) => onGap(e.target.value)} />
          </label>
        </div>
      )}
    </>
  );
}

interface TextProps {
  kind: TemplateSection["kind"];
  text: string;
  onText: (value: string) => void;
  span: string;
  onSpan: (value: string) => void;
}
export function SectionTextFields({ kind, text, onText, span, onSpan }: TextProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  return (
    <>
      {(kind === "label" || kind === "pending") && (
        <label className="block text-sm">
          {t("report-builder.text")}
          <Input value={text} maxLength={kind === "label" ? 500 : 200} onChange={(e) => onText(e.target.value)} />
        </label>
      )}
      {kind === "label" && (
        <label className="block text-sm">
          {t("report-builder.mergedColumnSpan")}
          <NumericInput min={1} max={256} value={span} onChange={(e) => onSpan(e.target.value)} />
        </label>
      )}
    </>
  );
}

interface AdvancedProps {
  sheet: TemplateWorksheet;
  section: TemplateSection;
  apply: (command: EditorCommand) => boolean;
}
/** Typed JSON configuration for the selected section; the section key cannot change. */
export function AdvancedSectionConfig({ sheet, section, apply }: AdvancedProps) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [json, setJson] = useState(JSON.stringify(section, null, 2));
  const [error, setError] = useState("");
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
    <details className="space-y-2">
      <summary className="cursor-pointer text-sm font-medium">{t("report-builder.advancedTypedSection")}</summary>
      <p className="text-xs text-muted-foreground">{t("report-builder.editTypedBindings")}</p>
      <Textarea
        aria-label={t("report-builder.sectionConfiguration")}
        className="font-mono text-xs"
        rows={12}
        value={json}
        onChange={(e) => setJson(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <Button type="button" variant="outline" onClick={advanced}>
        {t("report-builder.applyConfiguration")}
      </Button>
    </details>
  );
}
