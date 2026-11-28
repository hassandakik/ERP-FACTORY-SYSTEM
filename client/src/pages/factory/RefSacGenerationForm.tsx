import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  decimalUnits, formatDecimalUnits, MAX_REF_SAC_BATCH, refSacBatchTotals, refSacDraft, refSacGenerateBody,
  type RefSacDraft, type RefSacGenerate,
} from "@shared/factoryRefSacContracts";

type Draft = RefSacDraft & { key: number };
type Props = {
  companyId: number;
  remainingWeightKg: string;
  pending: boolean;
  onGenerate: (body: RefSacGenerate) => Promise<void>;
};

function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function RefSacGenerationForm({ companyId, remainingWeightKg, pending, onGenerate }: Props) {
  const nextKey = useRef(1);
  const blank = (): Draft => ({ key: nextKey.current++, weightKg: "", sellingPrice: "" });
  const [drafts, setDrafts] = useState<Draft[]>(() => [{ key: 0, weightKg: "", sellingPrice: "" }]);
  const [attempt, setAttempt] = useState<RefSacGenerate | null>(null);
  const [localError, setLocalError] = useState("");
  const inFlight = useRef(false);
  const parsed = drafts.map(({ weightKg, sellingPrice }) => refSacDraft.safeParse({ weightKg, sellingPrice }));
  const allValid = parsed.every((item) => item.success);
  const valid = parsed.flatMap((item) => item.success ? [item.data] : []);
  const totals = refSacBatchTotals(valid);
  const remaining = decimalUnits(remainingWeightKg, 3) - decimalUnits(totals.weightKg, 3);
  const exceeds = remaining < 0n;
  const locked = pending || !!attempt;

  function change(key: number, field: keyof RefSacDraft, value: string) {
    setDrafts((old) => old.map((draft) => draft.key === key ? { ...draft, [field]: value } : draft));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || pending || (!attempt && (!allValid || exceeds))) return;
    inFlight.current = true;
    setLocalError("");
    try {
      const body = attempt ?? refSacGenerateBody.parse({ expectedCompanyId: companyId, requestId: requestId(), sacks: valid });
      setAttempt(body);
      await onGenerate(body);
      setAttempt(null);
      setDrafts([blank()]);
    } catch {
      setLocalError("The batch was not confirmed. Retry unchanged, or check the sack list before starting a different batch.");
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-lg border bg-card p-4" data-testid="ref-sac-generation-form">
      <div>
        <h3 className="font-semibold">Generate REF SACs</h3>
        <p className="text-sm text-muted-foreground">Enter the actual weight and selling price for each sack. All inherit the master bale product and location.</p>
      </div>
      <fieldset disabled={locked} className="space-y-3">
        {drafts.map((draft, index) => (
          <div key={draft.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 rounded-md border p-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={"ref-sac-weight-" + draft.key}>Sack {index + 1} kg</Label>
              <Input id={"ref-sac-weight-" + draft.key} className="h-11 text-base" inputMode="decimal" required value={draft.weightKg} onChange={(event) => change(draft.key, "weightKg", event.target.value)} />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor={"ref-sac-price-" + draft.key}>Price ($)</Label>
              <Input id={"ref-sac-price-" + draft.key} className="h-11 text-base" inputMode="decimal" required value={draft.sellingPrice} onChange={(event) => change(draft.key, "sellingPrice", event.target.value)} />
            </div>
            <Button type="button" variant="outline" className="min-h-11" aria-label={"Remove sack " + (index + 1)} disabled={drafts.length === 1} onClick={() => setDrafts((old) => old.filter((item) => item.key !== draft.key))}>Remove</Button>
          </div>
        ))}
        <Button type="button" variant="outline" className="min-h-11" disabled={drafts.length >= MAX_REF_SAC_BATCH} onClick={() => setDrafts((old) => [...old, blank()])}>+ Add sack</Button>
      </fieldset>
      <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 sm:grid-cols-3" aria-live="polite">
        <div><p className="text-xs text-muted-foreground">Draft weight</p><strong>{totals.weightKg} kg</strong></div>
        <div><p className="text-xs text-muted-foreground">Selling value</p><strong>${totals.sellingValue}</strong></div>
        <div><p className="text-xs text-muted-foreground">Remaining after batch</p><strong className={exceeds ? "text-destructive" : ""}>{formatDecimalUnits(remaining, 3)} kg</strong></div>
      </div>
      {!attempt && exceeds && <p role="alert" className="text-sm text-destructive">This batch exceeds the remaining master bale weight.</p>}
      {!attempt && !allValid && drafts.some((draft) => draft.weightKg || draft.sellingPrice) && <p className="text-sm text-muted-foreground">Each sack needs positive kg (up to 3 decimals) and a nonnegative price (up to 2 decimals).</p>}
      {localError && <p role="alert" className="text-sm text-destructive">{localError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={pending || (!attempt && (!allValid || exceeds))}>{pending ? "Saving…" : attempt ? "Retry same batch" : "Generate " + drafts.length + " REF SACs"}</Button>
        {attempt && !pending && <Button type="button" variant="outline" className="min-h-11" onClick={() => {
          if (!window.confirm("Check the current sack list first. Starting a new batch will not undo any previous successful generation. Continue?")) return;
          setAttempt(null); setLocalError(""); setDrafts([blank()]);
        }}>Discard draft / start new</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Up to {MAX_REF_SAC_BATCH} sacks per batch; create more batches whenever weight remains.</p>
    </form>
  );
}
