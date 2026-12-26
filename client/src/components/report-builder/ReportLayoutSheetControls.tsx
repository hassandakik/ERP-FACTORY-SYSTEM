import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { reportBuilderCatalog } from "@/i18n/catalog/report-builder";

export function SheetControls({
  sheetKey,
  name,
  disabled,
  apply,
}: {
  sheetKey: string;
  name: string;
  disabled: boolean;
  apply: (c: EditorCommand) => boolean;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [draft, setDraft] = useState(name);
  const [confirm, setConfirm] = useState(false);
  return (
    <fieldset disabled={disabled} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        {t("report-builder.worksheetName")}
        <Input value={draft} maxLength={31} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "rename-sheet", sheetKey, name: draft })}>
        {t("report-builder.rename")}
      </Button>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "move-sheet", sheetKey, delta: -1 })}>
        {t("report-builder.moveLeft")}
      </Button>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "move-sheet", sheetKey, delta: 1 })}>
        {t("report-builder.moveRight")}
      </Button>
      {!confirm ? (
        <Button type="button" variant="outline" onClick={() => setConfirm(true)}>
          {t("report-builder.removeSheet")}
        </Button>
      ) : (
        <>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              if (apply({ kind: "remove-sheet", sheetKey })) setConfirm(false);
            }}
          >
            {t("report-builder.confirmRemoveSheet")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
            {t("report-builder.cancel")}
          </Button>
        </>
      )}
    </fieldset>
  );
}
export function BindingConfig({
  bindings,
  disabled,
  apply,
}: {
  bindings: TemplateDefinition["bindings"];
  disabled: boolean;
  apply: (c: EditorCommand) => boolean;
}) {
  const { t } = useModuleTranslation(reportBuilderCatalog);
  const [json, setJson] = useState(JSON.stringify(bindings, null, 2));
  const [error, setError] = useState("");
  return (
    <details className="space-y-2 rounded-md border p-3">
      <summary className="cursor-pointer font-medium">{t("report-builder.advancedSource")}</summary>
      <p className="text-xs text-muted-foreground">{t("report-builder.onlyTypedSource")}</p>
      <Textarea
        disabled={disabled}
        rows={10}
        className="font-mono text-xs"
        aria-label={t("report-builder.sourceBinding")}
        value={json}
        onChange={(e) => setJson(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          try {
            const value: unknown = JSON.parse(json);
            if (apply({ kind: "replace-bindings", bindings: value })) setError("");
          } catch {
            setError("Invalid binding JSON.");
          }
        }}
      >
        {t("report-builder.applyBindings")}
      </Button>
    </details>
  );
}
