import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { AccountMappingPicker } from "./AccountMappingPicker";
import type { MappingAdapter, MappingCatalog } from "./mappingModel";
import type { EditorCommand } from "./editorModel";
import { ManualInputKeys } from "./ManualInputKeys";
import { isAccountSource } from "./sourceBindingModel";
import type { SourceMappingDraft } from "./useSourceMappingDraft";

export function BindingList({
  definition,
  apply,
}: {
  definition: TemplateDefinition;
  apply: (c: EditorCommand) => boolean;
}) {
  return (
    <>
      {definition.bindings.map((b) => (
        <div className="flex justify-between gap-2 text-sm" key={b.key}>
          <span>
            {b.key} · {b.source} · {b.companyIds.length} companies · {b.period.mode}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              apply({ kind: "replace-bindings", bindings: definition.bindings.filter((v) => v.key !== b.key) })
            }
          >
            Remove
          </Button>
        </div>
      ))}
    </>
  );
}

export function SourceSelect({ catalog, draft }: { catalog: MappingCatalog; draft: SourceMappingDraft }) {
  return (
    <label>
      Source
      <select
        className="block w-full rounded border bg-background p-2"
        value={draft.source}
        onChange={(e) => draft.selectSource(catalog.sources.find((s) => s.id === e.target.value)?.id ?? "")}
      >
        <option value="">Choose source</option>
        {catalog.sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function CompanyChecklist({ catalog, draft }: { catalog: MappingCatalog; draft: SourceMappingDraft }) {
  const { companyIds, setCompanies } = draft;
  return (
    <div className="max-h-40 overflow-auto">
      {catalog.companies.map((c) => (
        <label className="block" key={c.companyId}>
          <input
            type="checkbox"
            checked={companyIds.includes(c.companyId)}
            onChange={(e) =>
              setCompanies(
                e.target.checked ? [...companyIds, c.companyId] : companyIds.filter((id) => id !== c.companyId)
              )
            }
          />{" "}
          {c.name} · {c.appMode ?? "Mode unspecified"}
        </label>
      ))}
    </div>
  );
}

function RecordScopeFields({ draft }: { draft: SourceMappingDraft }) {
  const { ids, setIds, allRecords, setAllRecords, maxRows, setMaxRows, source } = draft;
  return (
    <>
      <label>
        Explicit record IDs (optional; same IDs per selected company)
        <Input value={ids} onChange={(e) => setIds(e.target.value)} />
      </label>
      {!ids.trim() && source !== "intercompany-links" && (
        <label className="block text-sm">
          <input type="checkbox" checked={allRecords} onChange={(e) => setAllRecords(e.target.checked)} /> Confirm
          complete source cohort for selected companies (subject to row limit)
        </label>
      )}
      <label>
        Maximum rows
        <NumericInput min={1} max={5000} value={maxRows} onChange={(e) => setMaxRows(e.target.value)} />
      </label>
    </>
  );
}

interface ScopeProps {
  catalog: MappingCatalog;
  adapter?: MappingAdapter;
  disabled: boolean;
  draft: SourceMappingDraft;
}
/** Account picker for account sources; company and record scope for every other source. */
export function SourceScopeFields({ catalog, adapter, disabled, draft }: ScopeProps) {
  const { source } = draft;
  if (isAccountSource(source))
    return (
      <AccountMappingPicker
        key={source}
        catalog={catalog}
        adapter={adapter}
        members={draft.members}
        onChange={draft.setMembers}
        disabled={disabled}
      />
    );
  return (
    source && (
      <>
        <CompanyChecklist catalog={catalog} draft={draft} />
        {source === "manual-inputs" ? <ManualInputKeys draft={draft} /> : <RecordScopeFields draft={draft} />}
      </>
    )
  );
}
