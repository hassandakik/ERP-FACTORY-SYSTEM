import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { PropertiesTestCutoverPanel } from "./PropertiesTestCutoverPanel";
import { voidAsync } from "@/lib/voidAsync";
import {
  fresh,
  keyFor,
  loadDraft,
  parseQuickCutoverDraft,
  saveJson,
  storageKey,
  type Baseline,
  type Draft,
  type QuickCutoverProps as Props,
  type Result,
} from "./propertiesQuickCutoverModel";
import { runQuickCutoverPreview } from "./propertiesQuickCutoverPreview";
import {
  QuickCutoverEvidenceDetails,
  QuickCutoverExceptions,
  QuickCutoverPreviewSummary,
} from "./PropertiesQuickCutoverSections";

export { parseQuickCutoverDraft } from "./propertiesQuickCutoverModel";

export function PropertiesQuickCutoverReview(props: Props) {
  const [asOf, setAsOf] = useState(getAppDate());
  const [draft, setDraft] = useState<Draft>(() => loadDraft(props));
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [attested, setAttested] = useState(false);
  const [extra, setExtra] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [saveWarning, setSaveWarning] = useState(false);
  const draftStorageKey = storageKey(props);
  useEffect(() => {
    try {
      sessionStorage.setItem(draftStorageKey, JSON.stringify(draft));
      setSaveWarning(false);
    } catch {
      setSaveWarning(true);
    }
  }, [draft, draftStorageKey]);
  const invalidate = () => {
    setResult(null);
    setAttested(false);
    setError("");
  };
  const edit = (patch: Partial<Draft>) => {
    invalidate();
    setDraft((old) => ({ ...old, ...patch }));
  };
  const data = baseline?.data;
  const name = (id: number) => data?.topology.find((c) => c.id === id)?.name ?? "#" + id;
  const children =
    data?.topology.filter((c) => c.parentCompanyId === props.erpCompanyId && c.id !== props.companyId) ?? [];
  const purchasing = children.filter((c) => c.active && c.companyType === "erp" && c.baseCurrency === "USD");
  const excluded = children.filter((c) => !purchasing.some((x) => x.id === c.id));
  const suppliers = data?.phase2Review.supplierReview ?? [];
  const partnerProposals = suppliers.flatMap((s) => {
    const ids = [...new Set([...s.partnerCompanyIds, ...s.partnerJournalCompanyIds])];
    return s.proposedAction === "hold" &&
      s.active &&
      !s.deleted &&
      s.signedClosing !== null &&
      /^-?0(?:\.0+)?$/.test(s.signedClosing) &&
      !s.financialHolds.length &&
      ids.length === 1 &&
      excluded.some((c) => c.id === ids[0] && c.active && c.companyType === "supplier_partner")
      ? [{ supplier: s, partnerId: ids[0] }]
      : [];
  });
  const retained = partnerProposals.filter((p) => draft.retained[String(p.supplier.sourceSupplierId)] !== false);
  const unresolvedSupplierProposals = suppliers.filter(
    (s) =>
      s.proposedAction === "hold" &&
      !data?.internalSupplierIds.includes(s.sourceSupplierId) &&
      !s.deleted &&
      !retained.some((r) => r.supplier.sourceSupplierId === s.sourceSupplierId)
  );
  const exceptionCandidates = (data?.containers ?? []).filter((c) => c.companyId !== props.erpCompanyId);
  const heldParentIds = new Set(
    data?.phase2Review.parentReview.filter((p) => p.otw && p.status === "held").map((p) => p.containerId) ?? []
  );
  const visibleExceptions = exceptionCandidates.filter(
    (c) =>
      heldParentIds.has(c.containerId) ||
      extra.includes(keyFor(c)) ||
      !!draft.proofs[keyFor(c)] ||
      result?.preview.heldContainers.some((h) => h.containerId === c.containerId)
  );
  const capture = useMutation({
    mutationFn: async () => {
      const response = await apiRequest(
        "GET",
        API +
          "/cutover-baseline?erpCompanyId=" +
          props.erpCompanyId +
          "&asOf=" +
          encodeURIComponent(asOf) +
          "&compact=1",
        undefined,
        false,
        180000
      );
      const b = (await response.json()) as Baseline;
      if (
        b.data.propertiesCompanyId !== props.companyId ||
        b.data.erpCompanyId !== props.erpCompanyId ||
        b.data.asOf !== asOf ||
        b.data.postingAuthorized !== false
      )
        throw new Error("Unexpected company or audit baseline");
      if (!b.data.summary.isFormerParent)
        throw new Error("Choose the current global parent company, not an individual ERP child");
      return b;
    },
    onMutate: () => {
      invalidate();
      setBaseline(null);
      setExtra([]);
    },
    onSuccess: setBaseline,
    onError: (e: Error) => setError(e.message),
  });
  const preview = useMutation({
    mutationFn: async (): Promise<Result> =>
      await runQuickCutoverPreview({
        erpCompanyId: props.erpCompanyId,
        baseline,
        data,
        attested,
        draft,
        suppliers,
        unresolvedSupplierProposals,
        retained,
        children,
        purchasing,
        name,
      }),
    onMutate: () => {
      setResult(null);
      setError("");
    },
    onSuccess: setResult,
    onError: (e: Error & { status?: number; code?: string }) => {
      if (e.status === 409 && e.code === "PROPERTIES_CUTOVER_BASELINE_STALE") {
        setBaseline(null);
        setAttested(false);
        setError(
          e.message +
            " Your entered notes and exceptions are still in the draft. Capture fresh evidence and re-attest before verifying again."
        );
      } else {
        setError(e.status === 409 ? (e.code ? e.code + ": " : "Review conflict: ") + e.message : e.message);
      }
    },
  });
  const busy = capture.isPending || preview.isPending;
  const v = result?.preview;
  const clear =
    !!v && !v.heldContainers.length && !v.groupHolds.length && !v.parentHolds.length && !v.heldSupplierIds.length;
  return (
    <section
      id="properties-quick-review"
      className="space-y-4 rounded-md border p-4 scroll-mt-24"
      data-testid="properties-quick-cutover"
    >
      <h3 className="font-semibold">Existing OTW transfer — quick review</h3>
      <p className="text-sm text-muted-foreground">
        One complete fresh baseline, one combined review, one explicit isolated-test transfer. Original accounting and
        received POs stay protected. Saved inputs are drafts, not approvals.
      </p>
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
        <Button type="button" disabled={busy || !asOf} onClick={() => capture.mutate()}>
          {capture.isPending ? "Capturing full evidence…" : "1. Capture fresh review"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => saveJson("properties-review-draft.json", draft)}
        >
          Save draft file
        </Button>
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
      <p className="text-xs text-muted-foreground">
        {saveWarning
          ? "Browser draft storage is unavailable; use Save draft file."
          : "Draft inputs are saved in this browser tab. A reload requires a fresh capture and approval, but not retyping."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {data && baseline && (
        <>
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
          <div className="space-y-1 text-sm">
            <p>
              <strong>Purchasing group:</strong>{" "}
              {[name(props.erpCompanyId), ...purchasing.map((c) => c.name)].join(", ")} → {name(props.companyId)}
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
                  onChange={(e) =>
                    edit({ retained: { ...draft.retained, [r.supplier.sourceSupplierId]: e.target.checked } })
                  }
                />
                Keep {r.supplier.sourceName} (#{r.supplier.sourceSupplierId}) with {name(r.partnerId)}; balance{" "}
                {r.supplier.signedClosing}
              </label>
            ))}
            {!!unresolvedSupplierProposals.length && (
              <p role="alert" className="text-destructive">
                Supplier decisions need detailed review:{" "}
                {unresolvedSupplierProposals.map((s) => s.sourceName + " #" + s.sourceSupplierId).join(", ")}
              </p>
            )}
          </div>
          <QuickCutoverEvidenceDetails baseline={baseline} data={data} suppliers={suppliers} name={name} />
          <QuickCutoverExceptions
            draft={draft}
            busy={busy}
            visibleExceptions={visibleExceptions}
            exceptionCandidates={exceptionCandidates}
            name={name}
            edit={edit}
            setExtra={setExtra}
          />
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
              onChange={(e) => {
                setAttested(e.target.checked);
                setResult(null);
              }}
            />
            I reviewed the complete original cost, supplier, parent-journal and credit evidence, approve the displayed
            separate supplier creates and partner exclusions, full OTW group, preserved original stock/PO identities,
            and proposed parent changes. This is a read-only review, not posting approval.
          </label>
          <Button
            type="button"
            disabled={
              busy ||
              !attested ||
              draft.reviewEvidence.trim().length < 8 ||
              draft.reason.trim().length < 10 ||
              !data.containers.length ||
              !!unresolvedSupplierProposals.length
            }
            onClick={() => preview.mutate()}
          >
            {preview.isPending ? "Checking all reviews on one baseline…" : "2. Verify all reviews"}
          </Button>
          {v && <QuickCutoverPreviewSummary v={v} clear={clear} />}
        </>
      )}
      <PropertiesTestCutoverPanel
        compactMode
        erpCompanyId={props.erpCompanyId}
        asOf={asOf}
        baselineDigest={baseline?.digest}
        otw={clear && result ? result.otw : null}
        parent={clear && result ? result.parent : null}
        phase2Frozen={!!v}
        mappingVerified={!!v}
      />
    </section>
  );
}
