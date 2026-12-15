import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import {
  PropertiesTestCutoverPanel,
  reviewedTestLandedTotal,
  type TestOtwReview,
  type TestParentReview,
} from "./PropertiesTestCutoverPanel";
import { downloadJson } from "@/lib/downloadBlob";
import { voidAsync } from "@/lib/voidAsync";

type Props = { companyId: number; erpCompanyId: number };
type Company = {
  id: number;
  name: string;
  companyType: string;
  active: boolean;
  baseCurrency: string | null;
  parentCompanyId: number | null;
};
type Supplier = {
  sourceSupplierId: number;
  sourceName: string;
  sourceCode: string;
  active: boolean;
  deleted: boolean;
  signedClosing: string | null;
  relatedPoCount: number;
  partnerCompanyIds: number[];
  partnerJournalCompanyIds: number[];
  proposedAction: "create" | "hold";
  evidence: string;
  identityReviewReasons: string[];
  financialHolds: string[];
};
type ParentEvidence = {
  poId: number;
  companyId: number;
  containerId: number;
  containerNumber: string | null;
  otw: boolean;
  status: string;
  parentVoucherId: number | null;
  parentReceivableAccountId: number | null;
  heldReasons: string[];
  localCorrectionReviewRequired: boolean;
};
type Credit = {
  companyId: number;
  childCreditAccountId: number | null;
  originalParentReceivableAccountId: number | null;
  heldReasons: string[];
};
type Candidate = {
  containerId: number;
  companyId: number;
  containerNumber: string;
  cost: string | null;
  mixedOrMultiplePos: boolean;
  poIds: number[];
};
type Baseline = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    asOf: string;
    globalParentValue: string | null;
    topology: Company[];
    phase2Review: { supplierReview: Supplier[]; parentReview: ParentEvidence[]; creditReview: Credit[] };
    containers: Candidate[];
    internalSupplierIds: number[];
    creditSettings: { companyId: number; parentCreditAccountId: number | null }[];
    creditBalances: { companyId: number; childBalance: string | null; parentBalance: string | null }[];
    summary: {
      isFormerParent: boolean;
      containers: number;
      landedTotal: string | null;
      suppliers: number;
      historicalPos: number;
      issueCount: number;
      closedCompanyIds: number[];
    };
    postingAuthorized: false;
  };
};
type Proof = {
  voucherId: string;
  receivableId: string;
  correctionIds: string;
  previousNumber: string;
  evidence: string;
};
type Draft = {
  version: 1;
  propertiesCompanyId: number;
  erpCompanyId: number;
  reason: string;
  reviewEvidence: string;
  proofs: Record<string, Proof>;
  retained: Record<string, boolean>;
};
type CompactPreview = {
  baselineDigest: string;
  frozenDigest: string;
  supplierPlanDigest: string;
  otwDigest: string;
  parentDigest: string;
  provisioningDigest: string;
  containerIds: number[];
  heldContainers: { containerId: number; containerNumber: string | null; reasons: string[] }[];
  groupHolds: string[];
  parentHolds: string[];
  heldSupplierIds: number[];
  supplierCount: number;
  signedSupplierTotal: string;
  plannedSetup: { ledgers: number; suppliers: number; relationships: number };
  retainedPartnerSuppliers: { sourceSupplierId: number; partnerCompanyId: number }[];
  pairRows: {
    companyId: number;
    companyName: string;
    oldCreditAccountId: number | null;
    oldParentReceivableAccountId: number | null;
    oldCreditBalance: string | null;
    oldParentReceivableBalance: string | null;
  }[];
  postingAuthorized: false;
  productionActivationAuthorized: false;
};
type Result = { preview: CompactPreview; otw: TestOtwReview; parent: TestParentReview };
const defaultReason =
  "Centralize supplier history and unreceived OTW purchasing through Properties at recorded cost, preserving original accounting.";
const emptyProof: Proof = { voucherId: "", receivableId: "", correctionIds: "", previousNumber: "", evidence: "" };
const proofFields = ["voucherId", "receivableId", "correctionIds", "previousNumber", "evidence"] as const;
const proofLabels = {
  voucherId: "Parent voucher ID",
  receivableId: "Parent receivable account ID",
  correctionIds: "Existing correction voucher ID(s), comma-separated",
  previousNumber: "Previous container number (if renamed)",
  evidence: "Reviewed journal/renumbering evidence",
};
const keyFor = (c: Candidate) => [c.companyId, c.containerId, c.poIds.join(","), c.containerNumber].join(":");
const sameIds = (a: number[], b: number[]) =>
  a.length === b.length &&
  a
    .slice()
    .sort((x, y) => x - y)
    .join(",") ===
    b
      .slice()
      .sort((x, y) => x - y)
      .join(",");
const storageKey = (p: Props) => "properties-quick-cutover-draft-v1:" + p.companyId + ":" + p.erpCompanyId;
const fresh = (p: Props): Draft => ({
  version: 1,
  propertiesCompanyId: p.companyId,
  erpCompanyId: p.erpCompanyId,
  reason: defaultReason,
  reviewEvidence: "",
  proofs: {},
  retained: {},
});

/** Restore draft inputs only. Never store baselines, financial exports, preview
 * digests, backup assertions, passwords, posting confirmation or approval. */
export function parseQuickCutoverDraft(raw: unknown, p: Props): Draft {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid saved review draft");
  const d = raw as Partial<Draft>;
  if (d.version !== 1 || d.propertiesCompanyId !== p.companyId || d.erpCompanyId !== p.erpCompanyId)
    throw new Error("Saved draft belongs to a different company pair");
  if (
    typeof d.reason !== "string" ||
    d.reason.length > 1000 ||
    typeof d.reviewEvidence !== "string" ||
    d.reviewEvidence.length > 1000 ||
    !d.proofs ||
    typeof d.proofs !== "object" ||
    Array.isArray(d.proofs) ||
    !d.retained ||
    typeof d.retained !== "object" ||
    Array.isArray(d.retained) ||
    Object.keys(d.proofs).length > 200 ||
    Object.keys(d.retained).length > 100
  )
    throw new Error("Saved draft fields are invalid");
  const proofs: Record<string, Proof> = {};
  for (const [key, value] of Object.entries(d.proofs)) {
    if (
      !/^\d+:\d+:\d+(?:,\d+)*:[^\r\n]{1,100}$/.test(key) ||
      !value ||
      typeof value !== "object" ||
      proofFields.some(
        (field) => typeof value[field] !== "string" || value[field].length > (field === "evidence" ? 2000 : 40)
      )
    )
      throw new Error("Invalid saved exception");
    proofs[key] = Object.fromEntries(proofFields.map((field) => [field, value[field]])) as Proof;
  }
  const retained: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(d.retained)) {
    if (!/^\d+$/.test(key) || typeof value !== "boolean") throw new Error("Invalid saved partner decision");
    retained[key] = value;
  }
  return { ...fresh(p), reason: d.reason, reviewEvidence: d.reviewEvidence, proofs, retained };
}
function loadDraft(p: Props): Draft {
  try {
    const raw = sessionStorage.getItem(storageKey(p));
    return raw ? parseQuickCutoverDraft(JSON.parse(raw), p) : fresh(p);
  } catch {
    return fresh(p);
  }
}
function saveJson(filename: string, value: unknown) {
  downloadJson(value, filename);
}
function positive(value: string, label: string) {
  const n = Number(value);
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(n) || n <= 0 || n > 2147483647)
    throw new Error(`Enter a valid ${label}`);
  return n;
}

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
    mutationFn: async (): Promise<Result> => {
      if (!baseline || !data || !attested) throw new Error("Capture and explicitly review a fresh baseline first");
      const evidence = draft.reviewEvidence.trim(),
        reason = draft.reason.trim();
      if (evidence.length < 8 || reason.length < 10)
        throw new Error("Document the reviewed original purchase and journal evidence");
      const priced = data.containers.flatMap((c) =>
        c.cost === null || c.mixedOrMultiplePos ? [] : [{ ...c, cost: c.cost }]
      );
      if (data.containers.length < 1 || data.containers.length > 200 || priced.length !== data.containers.length)
        throw new Error("Complete group has missing, mixed or unsupported original PO costs; use detailed review");
      if (unresolvedSupplierProposals.length) throw new Error("Resolve supplier identity holds in detailed review");
      const mappings = suppliers.map((s) => ({
        sourceSupplierId: s.sourceSupplierId,
        action: s.proposedAction,
        targetSupplierId: null,
        evidence: [s.evidence, ...s.identityReviewReasons, ...s.financialHolds].join("; ").slice(0, 1000),
      }));
      const retainedPartnerSuppliers = retained.map((r) => ({
        sourceSupplierId: r.supplier.sourceSupplierId,
        partnerCompanyId: r.partnerId,
        evidence:
          "Operator reviewed and approved separate settled partner history: " +
          r.supplier.sourceName +
          " / " +
          name(r.partnerId),
      }));
      const childDecisions = children.map((c) => ({
        companyId: c.id,
        action: purchasing.some((x) => x.id === c.id) ? "reparent" : "keep",
        evidence: purchasing.some((x) => x.id === c.id)
          ? "Operator approved central purchasing through Properties; original accounting retained."
          : "Operator approved keeping this company under the original parent.",
      }));
      const legacyCredits = purchasing.flatMap((c) => {
        const old = data.creditSettings.find((s) => s.companyId === c.id)?.parentCreditAccountId ?? null;
        if (old === null) return [];
        const match = data.phase2Review.creditReview.find((x) => x.companyId === c.id);
        if (
          !match ||
          match.childCreditAccountId !== old ||
          match.heldReasons.length ||
          match.originalParentReceivableAccountId === null
        )
          throw new Error(`Unresolved former credit pair for ${c.name}; use detailed review`);
        return [
          {
            companyId: c.id,
            formerParentReceivableAccountId: match.originalParentReceivableAccountId,
            evidence:
              "Operator reviewed original child #" +
              old +
              " and parent #" +
              match.originalParentReceivableAccountId +
              " in baseline " +
              baseline.digest,
          },
        ];
      });
      const confirmations = priced.map((c) => {
        const raw = draft.proofs[keyFor(c)];
        if (!raw || !proofFields.some((f) => raw[f].trim()))
          return { containerId: c.containerId, cost: c.cost, evidence };
        const localCorrectionVoucherIds = raw.correctionIds.trim()
          ? raw.correctionIds.split(",").map((v) => positive(v.trim(), "correction voucher ID"))
          : [];
        if (
          localCorrectionVoucherIds.length > 2 ||
          new Set(localCorrectionVoucherIds).size !== localCorrectionVoucherIds.length
        )
          throw new Error(`Use one or two distinct correction IDs for ${c.containerNumber}`);
        const previousContainerNumber = raw.previousNumber.trim().toUpperCase();
        if (
          previousContainerNumber &&
          (!/^[A-Z]{4}\d{7}$/.test(previousContainerNumber) || localCorrectionVoucherIds.length !== 1)
        )
          throw new Error(`Previous container number requires one correction journal for ${c.containerNumber}`);
        if (raw.evidence.trim().length < 8) throw new Error(`Review evidence required for ${c.containerNumber}`);
        return {
          containerId: c.containerId,
          cost: c.cost,
          evidence,
          parentProof: {
            voucherId: positive(raw.voucherId, "parent voucher ID"),
            receivableAccountId: positive(raw.receivableId, "receivable account ID"),
            evidence: raw.evidence.trim(),
            ...(localCorrectionVoucherIds.length ? { localCorrectionVoucherIds } : {}),
            ...(previousContainerNumber ? { previousContainerNumber } : {}),
          },
        };
      });
      const containerIds = data.containers.map((c) => c.containerId);
      const otwRequest = {
        baselineDigest: baseline.digest,
        postingDate: data.asOf,
        reason,
        mappings,
        containerIds,
        fullGroup: true,
        retainedPartnerSuppliers,
        confirmations,
        stockIdentityMode: "preserve-original-identities",
        sourcePoNumberMode: "preserve-original-identities",
        matchedParentEvidenceReview: evidence,
        stockMappings: [],
      };
      const parentRequest = { baselineDigest: baseline.digest, childDecisions, legacyCredits };
      const response = await apiRequest(
        "POST",
        API + "/historical-otw-preview",
        {
          erpCompanyId: props.erpCompanyId,
          asOf: data.asOf,
          reviewEvidence: evidence,
          otw: otwRequest,
          parent: parentRequest,
        },
        false,
        180000
      );
      const v = (await response.json()) as CompactPreview;
      if (
        v.baselineDigest !== baseline.digest ||
        v.postingAuthorized !== false ||
        v.productionActivationAuthorized !== false ||
        !sameIds(v.containerIds, containerIds)
      )
        throw new Error("Review scope changed; capture again");
      return {
        preview: v,
        otw: {
          baselineDigest: baseline.digest,
          digest: v.otwDigest,
          request: otwRequest,
          fullGroup: true,
          containerIds,
          landedTotal: reviewedTestLandedTotal(confirmations.map((c) => c.cost)),
        },
        parent: {
          baselineDigest: baseline.digest,
          digest: v.parentDigest,
          provisioningDigest: v.provisioningDigest,
          request: parentRequest,
          containerIds: v.containerIds,
        },
      };
    },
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
                    {name(r.companyId)}: child #{r.childCreditAccountId ?? "—"} ({b?.childBalance ?? "—"}) ↔ former
                    parent #{r.originalParentReceivableAccountId ?? "—"} ({b?.parentBalance ?? "—"}){" "}
                    {r.heldReasons.join("; ")}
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
          <div className="space-y-2">
            <h4 className="font-medium text-sm">Exceptions only</h4>
            {!visibleExceptions.length && (
              <p className="text-sm text-muted-foreground">No manual parent-journal exception currently identified.</p>
            )}
            {visibleExceptions.map((c) => {
              const key = keyFor(c),
                p = draft.proofs[key] ?? emptyProof;
              return (
                <div key={key} className="rounded border p-3 space-y-2">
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
            })}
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
          {v && (
            <div className="space-y-2 rounded border p-3 text-sm">
              <p className="font-medium">
                {clear ? "All non-provisioning review checks passed." : "Review holds require attention."}
              </p>
              <p>
                {v.containerIds.length} containers · {v.supplierCount} supplier identities to transfer · signed supplier
                total USD {v.signedSupplierTotal}.
              </p>
              <p>
                Proposed dedicated setup: {v.plannedSetup.ledgers} trading ledgers, {v.plannedSetup.suppliers} partner
                suppliers, {v.plannedSetup.relationships} relationships; separate new parent-credit and clearing pairs
                are created during the authorized transaction.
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
          )}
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
