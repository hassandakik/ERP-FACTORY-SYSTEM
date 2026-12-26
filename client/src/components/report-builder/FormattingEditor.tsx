import { useState } from "react";
import { Button } from "@/components/ui/button";
import { worksheetFormattingSchema } from "@shared/reportBuilder/worksheetFormatting";
import type { TemplateWorksheet } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
import { ColorOverride, FormattingJsonEditor } from "./FormattingControls";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";
interface Props {
  sheet: TemplateWorksheet;
  sectionKey: string | null;
  disabled: boolean;
  apply: (command: EditorCommand) => boolean;
}
type WorksheetFormatting = NonNullable<TemplateWorksheet["formatting"]>;
/** Replaces only the selected section's whole-section override; other overrides are kept. */
function withSectionStyle(current: WorksheetFormatting, sectionKey: string, style: object) {
  return {
    ...current,
    overrides: [
      ...current.overrides.filter((v) => v.sectionKey !== sectionKey || v.role !== "all" || v.field !== undefined),
      { sectionKey, role: "all", style },
    ],
  };
}
export function FormattingEditor({ sheet, sectionKey, disabled, apply }: Props) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const existing = sheet.formatting?.overrides.find(
    (v) => v.sectionKey === sectionKey && v.role === "all" && v.field === undefined
  )?.style;
  const [fill, setFill] = useState(existing?.fill ?? "#FFFFFF");
  const [fontColor, setFontColor] = useState(existing?.fontColor ?? "#000000");
  const [bold, setBold] = useState(existing?.bold ?? false);
  const [changeFill, setChangeFill] = useState(false);
  const [changeFont, setChangeFont] = useState(false);
  const [changeBold, setChangeBold] = useState(false);
  const style = () => {
    if (!sectionKey) return;
    const current = sheet.formatting ?? worksheetFormattingSchema.parse({});
    const next = {
      ...existing,
      ...(changeFill ? { fill } : {}),
      ...(changeFont ? { fontColor } : {}),
      ...(changeBold ? { bold } : {}),
    };
    apply({ kind: "set-formatting", sheetKey: sheet.key, formatting: withSectionStyle(current, sectionKey, next) });
  };
  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-md border p-3">
      <legend className="px-1 font-medium">{t("report-builder.formatting")}</legend>
      <p className="text-xs text-muted-foreground">{t("report-builder.originalStyleSamples")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <ColorOverride
          label={t("report-builder.fill")}
          overrideLabel={t("report-builder.overrideFill")}
          colorLabel={t("report-builder.fillColor")}
          enabled={changeFill}
          onEnabled={setChangeFill}
          color={fill}
          onColor={setFill}
        />
        <ColorOverride
          label={t("report-builder.text")}
          overrideLabel={t("report-builder.overrideTextColor")}
          colorLabel={t("report-builder.textColor")}
          enabled={changeFont}
          onEnabled={setChangeFont}
          color={fontColor}
          onColor={setFontColor}
        />
        <label className="text-sm">
          <input type="checkbox" checked={changeBold} onChange={(e) => setChangeBold(e.target.checked)} />{" "}
          {t("report-builder.overrideBold")}
        </label>
        <label className="text-sm">
          <input type="checkbox" disabled={!changeBold} checked={bold} onChange={(e) => setBold(e.target.checked)} />{" "}
          {t("report-builder.bold")}
        </label>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={!sectionKey || !(changeFill || changeFont || changeBold)}
        onClick={style}
      >
        {t("report-builder.applySectionStyle")}
      </Button>
      <FormattingJsonEditor sheet={sheet} apply={apply} />
    </fieldset>
  );
}
