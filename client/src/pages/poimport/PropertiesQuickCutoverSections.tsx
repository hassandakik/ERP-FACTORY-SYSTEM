// Extracted from ./PropertiesQuickCutoverReview.tsx: presentational review sections.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import {
  emptyProof,
  keyFor,
  proofFields,
  proofLabels,
  saveJson,
  type Baseline,
  type Candidate,
  type CompactPreview,
  type Draft,
  type Supplier,
} from "./propertiesQuickCutoverModel";

export function QuickCutoverEvidenceDetails({
  baseline,
  data,
  suppliers,
  name,
}: {
  baseline: Baseline;
  data: Baseline["data"];
  suppliers: Supplier[];
  name: (id: number) => string;
}) {
  return (
    <>
      <details className="rounded border p-2">
        <summary className="cursor-pointer text-sm font-medium">
          Supplier decisions and original credit pairs ({suppliers.length} suppliers)
        </summary>
        <div className="max-h-64 overflow-auto text-sm">
          {suppliers.map((s) => (
            <p key={s.sourceSupplierId}>
              {s.sourceName} #{s.sourceSupplierId} · {s.signedClosing ?? "Unresolved"} ·{" "}
              {s.proposedAction === "create" ? "Create separately" : "Hold"} {s.identityReviewReasons.join("; ")}{" "}
              {s.financialHolds.join("; ")}
            </p>
          ))}
          {data.phase2Review.creditReview.map((r) => {
            const b = data.creditBalances.find((x) => x.companyId === r.companyId);
            return (
              <p key={r.companyId}>
                {name(r.companyId)}: child #{r.childCreditAccountId ?? "—"} ({b?.childBalance ?? "—"}) ↔ former parent #
                {r.originalParentReceivableAccountId ?? "—"} ({b?.parentBalance ?? "—"}) {r.heldReasons.join("; ")}
              </p>
            );
          })}
        </div>
        <Button
          variant="outline"
          type="button"
          size="sm"
          onClick={() => saveJson("properties-compact-review-evidence.json", baseline)}
        >
          Download review evidence
        </Button>
      </details>
      <details className="rounded border p-2">
        <summary className="cursor-pointer text-sm font-medium">
          OTW costs and original journal matches ({data.containers.length} containers)
        </summary>
        <div className="max-h-64 overflow-auto text-sm">
          {data.containers.map((c) => {
            const p = data.phase2Review.parentReview.find((r) => r.containerId === c.containerId);
            return (
              <p key={c.containerId}>
                {c.containerNumber} · {name(c.companyId)} · USD {c.cost ?? "Unresolved"}{" "}
                {p ? "· Parent journal #" + (p.parentVoucherId ?? "unresolved") : ""} {p?.heldReasons.join("; ")}
              </p>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Use detailed review for the complete underlying accounting export.
        </p>
      </details>
    </>
  );
}

export function QuickCutoverExceptions({
  draft,
  busy,
  visibleExceptions,
  exceptionCandidates,
  name,
  edit,
  setExtra,
}: {
  draft: Draft;
  busy: boolean;
  visibleExceptions: Candidate[];
  exceptionCandidates: Candidate[];
  name: (id: number) => string;
  edit: (patch: Partial<Draft>) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
}) {
  return (
    <div className="space-y-2">
      <h4 className="font-medium text-sm">Exceptions only</h4>
      {!visibleExceptions.length && (
        <p className="text-sm text-muted-foreground">No manual parent-journal exception currently identified.</p>
      )}
      {visibleExceptions.map((c) => (
        <QuickCutoverExceptionCard
          key={keyFor(c)}
          c={c}
          draft={draft}
          busy={busy}
          name={name}
          edit={edit}
          setExtra={setExtra}
        />
      ))}
      <label className="text-sm">
        Add another parent-journal exception
        <select
          value=""
          className="ms-2 max-w-full rounded border bg-background p-2"
          disabled={busy}
          onChange={(e) => {
            if (e.target.value) setExtra((old) => [...new Set([...old, e.target.value])]);
          }}
        >
          <option value="">Choose container (optional)</option>
          {exceptionCandidates
            .filter((c) => !visibleExceptions.some((v) => v.containerId === c.containerId))
            .map((c) => (
              <option key={keyFor(c)} value={keyFor(c)}>
                {c.containerNumber} — {name(c.companyId)}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

export function QuickCutoverPreviewSummary({ v, clear }: { v: CompactPreview; clear: boolean }) {
  return (
    <div className="space-y-2 rounded border p-3 text-sm">
      <p className="font-medium">
        {clear ? "All non-provisioning review checks passed." : "Review holds require attention."}
      </p>
      <p>
        {v.containerIds.length} containers · {v.supplierCount} supplier identities to transfer · signed supplier total
        USD {v.signedSupplierTotal}.
      </p>
      <p>
        Proposed dedicated setup: {v.plannedSetup.ledgers} trading ledgers, {v.plannedSetup.suppliers} partner
        suppliers, {v.plannedSetup.relationships} relationships; separate new parent-credit and clearing pairs are
        created during the authorized transaction.
      </p>
      {!!v.retainedPartnerSuppliers.length && (
        <p>
          Confirmed retained supplier identities:{" "}
          {v.retainedPartnerSuppliers.map((r) => "#" + r.sourceSupplierId).join(", ")}
        </p>
      )}
      {!!v.heldSupplierIds.length && (
        <p role="alert" className="text-destructive">
          Held supplier IDs: {v.heldSupplierIds.join(", ")}
          <ErrorHelpButton />
        </p>
      )}
      {[...v.groupHolds, ...v.parentHolds].map((h, i) => (
        <p key={i} className="text-destructive">
          {h}
        </p>
      ))}
      {v.heldContainers.map((h) => (
        <p key={h.containerId} className="text-destructive">
          {h.containerNumber ?? h.containerId}: {h.reasons.join("; ")}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer">Exact reviewed account pairs</summary>
        {v.pairRows.map((r) => (
          <p key={r.companyId}>
            {r.companyName}: #{r.oldCreditAccountId ?? "—"} ({r.oldCreditBalance ?? "—"}) ↔ #
            {r.oldParentReceivableAccountId ?? "—"} ({r.oldParentReceivableBalance ?? "—"})
          </p>
        ))}
      </details>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => saveJson("properties-quick-review-plan.json", v)}
      >
        Download review summary
      </Button>
    </div>
  );
}

function QuickCutoverExceptionCard({
  c,
  draft,
  busy,
  name,
  edit,
  setExtra,
}: {
  c: Candidate;
  draft: Draft;
  busy: boolean;
  name: (id: number) => string;
  edit: (patch: Partial<Draft>) => void;
  setExtra: Dispatch<SetStateAction<string[]>>;
}) {
  const key = keyFor(c),
    p = draft.proofs[key] ?? emptyProof;
  return (
    <div className="rounded border p-3 space-y-2">
      <p className="text-sm font-medium">
        {c.containerNumber} · {name(c.companyId)} · PO #{c.poIds.join(", ")}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {proofFields.map((f) => (
          <label className={"text-xs " + (f === "evidence" ? "sm:col-span-2" : "")} key={f}>
            {proofLabels[f]}
            <input
              className="block w-full rounded border bg-background p-2 text-sm"
              value={p[f]}
              disabled={busy}
              maxLength={f === "evidence" ? 2000 : f === "previousNumber" ? 11 : 40}
              onChange={(e) => edit({ proofs: { ...draft.proofs, [key]: { ...p, [f]: e.target.value } } })}
            />
          </label>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() => {
          const proofs = { ...draft.proofs };
          delete proofs[key];
          edit({ proofs });
          setExtra((old) => old.filter((x) => x !== key));
        }}
      >
        Clear exception
      </Button>
    </div>
  );
}
