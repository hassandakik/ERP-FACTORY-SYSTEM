import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { manualEntry, type ManualEntry } from "./sourceBindingModel";
import type { SourceMappingDraft } from "./useSourceMappingDraft";

function isManualKind(k: string): k is ManualEntry["kind"] {
  return k === "money" || k === "quantity" || k === "text" || k === "date" || k === "boolean";
}
function ManualUnitInput({ draft }: { draft: SourceMappingDraft }) {
  const { manualKind, manualUnit, setManualUnit } = draft;
  if (manualKind !== "money" && manualKind !== "quantity") return null;
  return (
    <Input
      aria-label={manualKind === "money" ? "Manual currency" : "Manual quantity unit"}
      value={manualUnit}
      maxLength={manualKind === "money" ? 3 : 50}
      onChange={(e) => setManualUnit(e.target.value)}
    />
  );
}
/** Typed manual input keys owned by this template; values are entered separately. */
export function ManualInputKeys({ draft }: { draft: SourceMappingDraft }) {
  const { manualEntries, setManualEntries, manualKey, setManualKey, manualKind, setManualKind, setManualUnit } = draft;
  const addKey = () => {
    const key = manualKey.trim();
    setManualEntries([...manualEntries, manualEntry(key, manualKind, draft.manualUnit)]);
    setManualKey("");
    setManualUnit("");
  };
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Select the owning company and keys for this template. Values are entered separately as authorized revisions.
      </p>
      {manualEntries.map((entry) => (
        <div key={entry.key} className="flex justify-between gap-2 text-sm">
          <span>
            {entry.key} · {entry.kind}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setManualEntries(manualEntries.filter((e) => e.key !== entry.key))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Input
        aria-label="Manual input key"
        value={manualKey}
        maxLength={80}
        onChange={(e) => setManualKey(e.target.value)}
      />
      <select
        aria-label="Manual input type"
        className="w-full rounded border bg-background p-2"
        value={manualKind}
        onChange={(e) => {
          const k = e.target.value;
          if (isManualKind(k)) {
            setManualKind(k);
            setManualUnit("");
          }
        }}
      >
        <option value="money">Money</option>
        <option value="quantity">Quantity</option>
        <option value="text">Text</option>
        <option value="date">Date</option>
        <option value="boolean">Boolean</option>
      </select>
      <ManualUnitInput draft={draft} />
      <Button
        type="button"
        variant="outline"
        disabled={
          !manualKey.trim() || manualEntries.length >= 100 || manualEntries.some((e) => e.key === manualKey.trim())
        }
        onClick={addKey}
      >
        Add input key
      </Button>
    </div>
  );
}
