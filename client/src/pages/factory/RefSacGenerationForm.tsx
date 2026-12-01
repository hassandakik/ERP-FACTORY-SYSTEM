import { Button } from "@/components/ui/button";
import { MAX_REF_SAC_BATCH, type RefSacDraft, type RefSacGenerate } from "@shared/factoryRefSacContracts";
import {
  RefSacBatchActions,
  RefSacBatchMessages,
  RefSacBatchTotals,
  RefSacSackRow,
  useRefSacGenerationForm,
} from "./RefSacGenerationParts";

type Props = {
  companyId: number;
  remainingWeightKg: string;
  pending: boolean;
  onGenerate: (body: RefSacGenerate) => Promise<void>;
};

export function RefSacGenerationForm({ companyId, remainingWeightKg, pending, onGenerate }: Props) {
  const form = useRefSacGenerationForm(companyId, remainingWeightKg, pending, onGenerate);
  const { drafts, setDrafts, attempt, allValid, exceeds } = form;
  const change = (key: number, field: keyof RefSacDraft, value: string) =>
    setDrafts((old) => old.map((draft) => (draft.key === key ? { ...draft, [field]: value } : draft)));
  const remove = (key: number) => setDrafts((old) => old.filter((item) => item.key !== key));
  const touched = drafts.some((draft) => draft.weightKg || draft.sellingPrice);

  return (
    <form
      onSubmit={(event) => void form.submit(event)}
      className="space-y-4 rounded-lg border bg-card p-4"
      data-testid="ref-sac-generation-form"
    >
      <div>
        <h3 className="font-semibold">Generate REF SACs</h3>
        <p className="text-sm text-muted-foreground">
          Enter the actual weight and selling price for each sack. All inherit the master bale product and location.
        </p>
      </div>
      <fieldset disabled={pending || !!attempt} className="space-y-3">
        {drafts.map((draft, index) => (
          <RefSacSackRow
            key={draft.key}
            draft={draft}
            index={index}
            only={drafts.length === 1}
            onChange={change}
            onRemove={remove}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={drafts.length >= MAX_REF_SAC_BATCH}
          onClick={() => setDrafts((old) => [...old, form.blank()])}
        >
          + Add sack
        </Button>
      </fieldset>
      <RefSacBatchTotals
        weightKg={form.totals.weightKg}
        sellingValue={form.totals.sellingValue}
        remaining={form.remaining}
        exceeds={exceeds}
      />
      <RefSacBatchMessages
        showExceeds={!attempt && exceeds}
        showInvalid={!attempt && !allValid && touched}
        localError={form.localError}
      />
      <RefSacBatchActions
        pending={pending}
        retrying={!!attempt}
        submitDisabled={pending || (!attempt && (!allValid || exceeds))}
        count={drafts.length}
        onStartNew={form.startNew}
      />
      <p className="text-xs text-muted-foreground">
        Up to {MAX_REF_SAC_BATCH} sacks per batch; create more batches whenever weight remains.
      </p>
    </form>
  );
}
