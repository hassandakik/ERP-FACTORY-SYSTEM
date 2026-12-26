// Controls of the Properties quick cutover review: draft toolbar, baseline summary,
// group/supplier review and the attestation step.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
import {
  fresh,
  parseQuickCutoverDraft,
  saveJson,
  type Baseline,
  type Company,
  type Draft,
  type QuickCutoverProps as Props,
  type Supplier,
} from "./propertiesQuickCutoverModel";
import type { PartnerProposal } from "./propertiesQuickCutoverPreview";

export interface QuickCutoverToolbarProps {
  props: Props;
  asOf: string;
  setAsOf: (value: string) => void;
  busy: boolean;
  capturePending: boolean;
  onCapture: () => void;
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  setBaseline: (value: Baseline | null) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
  setError: (value: string) => void;
  invalidate: () => void;
}

export function QuickCutoverToolbar({
  props,
  asOf,
  setAsOf,
  busy,
  capturePending,
  onCapture,
  draft,
  setDraft,
  setBaseline,
  setExtra,
  setError,
  invalidate,
}: QuickCutoverToolbarProps) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        Audit date
        <input
          type="date"
          className="block rounded border bg-background p-2"
          value={asOf}
          disabled={busy}
          onChange={(e) => {
            setAsOf(e.target.value);
            setBaseline(null);
            invalidate();
          }}
        />
      </label>
      <Button type="button" disabled={busy || !asOf} onClick={onCapture}>
        {capturePending ? "Capturing full evidence…" : "1. Capture fresh review"}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => saveJson("properties-review-draft.json", draft)}
      >
        Save draft file
      </Button>
      <DraftFileInput props={props} busy={busy} setDraft={setDraft} setError={setError} invalidate={invalidate} />
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => {
          invalidate();
          setDraft(fresh(props));
          setExtra([]);
        }}
      >
        Clear draft
      </Button>
    </div>
  );
}

function DraftFileInput({
  props,
  busy,
  setDraft,
  setError,
  invalidate,
}: Pick<QuickCutoverToolbarProps, "props" | "busy" | "setDraft" | "setError" | "invalidate">) {
  return (
    <label className="text-sm">
      Load draft file
      <input
        aria-label="Load saved cutover draft"
        type="file"
        accept=".json,application/json"
        className="block max-w-64 text-xs"
        disabled={busy}
        onChange={voidAsync(async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            if (file.size > 1000000) throw new Error("Saved draft is too large");
            const restored = parseQuickCutoverDraft(JSON.parse(await file.text()), props);
            invalidate();
            setDraft(restored);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Invalid draft");
          }
        })}
      />
    </label>
  );
}

export function QuickCutoverBaselineSummary({
  data,
  suppliers,
  retained,
}: {
  data: Baseline["data"];
  suppliers: Supplier[];
  retained: PartnerProposal[];
}) {
  return (
    <div className="grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
      <p>
        <strong>{data.summary.containers}</strong> unreceived OTW containers
      </p>
      <p>
        <strong>USD {data.summary.landedTotal ?? "Unresolved"}</strong> at cost
      </p>
      <p>
        <strong>{suppliers.filter((s) => s.proposedAction === "create").length}</strong> separate supplier creates
      </p>
      <p>
        <strong>{retained.length}</strong> separate partner supplier exclusions proposed
      </p>
      <p>Historical PO references protected: {data.summary.historicalPos}</p>
      <p>Baseline balance/FX issues: {data.summary.issueCount}</p>
    </div>
  );
}

export function QuickCutoverGroupReview({
  props,
  name,
  purchasing,
  excluded,
  partnerProposals,
  unresolvedSupplierProposals,
  draft,
  busy,
  edit,
}: {
  props: Props;
  name: (id: number) => string;
  purchasing: Company[];
  excluded: Company[];
  partnerProposals: PartnerProposal[];
  unresolvedSupplierProposals: Supplier[];
  draft: Draft;
  busy: boolean;
  edit: (patch: Partial<Draft>) => void;
}) {
  return (
    <div className="space-y-1 text-sm">
      <p>
        <strong>Purchasing group:</strong> {[name(props.erpCompanyId), ...purchasing.map((c) => c.name)].join(", ")} →{" "}
        {name(props.companyId)}
      </p>
      <p>
        <strong>Keep original parent:</strong> {excluded.map((c) => c.name).join(", ") || "None"}
      </p>
      {partnerProposals.map((r) => (
        <label className="flex items-start gap-2" key={r.supplier.sourceSupplierId}>
          <input
            type="checkbox"
            disabled={busy}
            checked={draft.retained[String(r.supplier.sourceSupplierId)] !== false}
            onChange={(e) => edit({ retained: { ...draft.retained, [r.supplier.sourceSupplierId]: e.target.checked } })}
          />
          Keep {r.supplier.sourceName} (#{r.supplier.sourceSupplierId}) with {name(r.partnerId)}; balance{" "}
          {r.supplier.signedClosing}
        </label>
      ))}
      {!!unresolvedSupplierProposals.length && (
        <p role="alert" className="text-destructive">
          Supplier decisions need detailed review:{" "}
          {unresolvedSupplierProposals.map((s) => s.sourceName + " #" + s.sourceSupplierId).join(", ")}
          <ErrorHelpButton />
        </p>
      )}
    </div>
  );
}

export function QuickCutoverAttestation({
  draft,
  busy,
  edit,
  attested,
  onAttestedChange,
  canVerify,
  previewPending,
  onVerify,
}: {
  draft: Draft;
  busy: boolean;
  edit: (patch: Partial<Draft>) => void;
  attested: boolean;
  onAttestedChange: (checked: boolean) => void;
  canVerify: boolean;
  previewPending: boolean;
  onVerify: () => void;
}) {
  return (
    <>
      <label className="block text-sm">
        Cutover reason
        <input
          className="block w-full rounded border bg-background p-2"
          value={draft.reason}
          disabled={busy}
          maxLength={1000}
          onChange={(e) => edit({ reason: e.target.value })}
        />
      </label>
      <label className="block text-sm">
        Original cost and accounting review reference / notes
        <input
          className="block w-full rounded border bg-background p-2"
          value={draft.reviewEvidence}
          disabled={busy}
          maxLength={1000}
          placeholder="Your verified invoice and original journal review reference"
          onChange={(e) => edit({ reviewEvidence: e.target.value })}
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={attested}
          disabled={busy}
          onChange={(e) => onAttestedChange(e.target.checked)}
        />
        I reviewed the complete original cost, supplier, parent-journal and credit evidence, approve the displayed
        separate supplier creates and partner exclusions, full OTW group, preserved original stock/PO identities, and
        proposed parent changes. This is a read-only review, not posting approval.
      </label>
      <Button type="button" disabled={!canVerify} onClick={onVerify}>
        {previewPending ? "Checking all reviews on one baseline…" : "2. Verify all reviews"}
      </Button>
    </>
  );
}
