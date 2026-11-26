import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import type { EditorCommand } from "./editorModel";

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
  const [draft, setDraft] = useState(name);
  const [confirm, setConfirm] = useState(false);
  return (
    <fieldset disabled={disabled} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        Worksheet name
        <Input value={draft} maxLength={31} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "rename-sheet", sheetKey, name: draft })}>
        Rename
      </Button>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "move-sheet", sheetKey, delta: -1 })}>
        Move left
      </Button>
      <Button type="button" variant="outline" onClick={() => apply({ kind: "move-sheet", sheetKey, delta: 1 })}>
        Move right
      </Button>
      {!confirm ? (
        <Button type="button" variant="outline" onClick={() => setConfirm(true)}>
          Remove sheet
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
            Confirm remove sheet
          </Button>
          <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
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
  const [json, setJson] = useState(JSON.stringify(bindings, null, 2));
  const [error, setError] = useState("");
  return (
    <details className="space-y-2 rounded-md border p-3">
      <summary className="cursor-pointer font-medium">Advanced source binding configuration</summary>
      <p className="text-xs text-muted-foreground">
        Only typed source selections are accepted. Server authorization is still required; this editor does not fetch
        source data.
      </p>
      <Textarea
        disabled={disabled}
        rows={10}
        className="font-mono text-xs"
        aria-label="Source binding configuration"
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
        Apply bindings
      </Button>
    </details>
  );
}
