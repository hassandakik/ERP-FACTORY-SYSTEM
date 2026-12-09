import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, getAppDate } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { SupplierTransferPreviewPanel } from "./SupplierTransferPreviewPanel";
import { PropertiesParentCutoverPreviewPanel } from "./PropertiesParentCutoverPreviewPanel";
import { PropertiesTestCutoverPanel, type TestOtwReview, type TestParentReview } from "./PropertiesTestCutoverPanel";
import { PropertiesQuickCutoverReview } from "./PropertiesQuickCutoverReview";

type Supplier = { id: number; companyId: number; name: string; code: string; active: boolean; deleted: boolean };
type Phase2Review = {
  supplierReview: Array<{
    sourceSupplierId: number;
    proposedAction: "create" | "hold";
    evidence: string;
    identityReviewReasons: string[];
    financialHolds: string[];
  }>;
  parentReview: Array<{
    poId: number;
    companyId: number;
    poNumber: string;
    containerNumber: string | null;
    otw: boolean;
    status: string;
    parentVoucherId: number | null;
    parentReceivableAccountId: number | null;
    localCorrectionReviewRequired: boolean;
    heldReasons: string[];
  }>;
  creditReview: Array<{
    companyId: number;
    childCreditAccountId: number | null;
    originalParentReceivableAccountId: number | null;
    linkIds: number[];
    reciprocalSamePair: boolean;
    missingDurableLink: boolean;
    heldReasons: string[];
  }>;
  evidenceDigests: Record<string, string>;
};
type Mapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
type Baseline = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    asOf: string;
    affectedCompanyIds: number[];
    topology: Array<{
      id: number;
      name: string;
      companyType: string;
      active: boolean;
      baseCurrency: string | null;
      parentCompanyId: number | null;
    }>;
    documents: {
      settings: Array<{ companyId: number; parentCreditAccountId: number | null }>;
      ledgerMasters: Array<{
        id: number;
        companyId: number;
        name: string;
        accountType: string;
        active: boolean;
        deletedAt: unknown;
        openingBalance: string | null;
      }>;
      supplierMasters: Supplier[];
      voucherRows: unknown[];
      entries: unknown[];
      pos: unknown[];
      physical: Array<{ id: number; grandTotal: string | null }>;
    };
    phase2Review: Phase2Review;
    analysis: {
      supplierRows: Array<{
        supplierId: number;
        ownerCompanyId: number;
        name: string;
        code: string;
        total: string;
        matchCandidates: Array<{ supplierId: number; reason: string; conflictingTaxIds: boolean }>;
      }>;
      containers: Array<{ containerId: number; containerNumber: string | null; scope: string }>;
      internalSupplierIds: number[];
      historicalOtwGroupPreflight: {
        rows: Array<{
          containerId: number;
          containerNumber: string;
          companyId: number;
          historyOnly: boolean;
          alreadyLinked: boolean;
          mixedOrMultiplePos: boolean;
        }>;
        companies: Array<{
          companyId: number;
          containers: number;
          purchaseOrders: number;
          historyOnlyOrLinked: number;
          foreignSupplierPos: number;
          parentPaidFreightPos: number;
          legacyPeriodicPos: number;
          missingOrConflictingGitPos: number;
          foreignSupplierWithoutRecordedParentPos: number;
        }>;
        postingAuthorized: false;
      };
      parentLinks: Array<{ status: string }>;
      duplicateIdentityCandidates: unknown[];
      issues: Array<{ code: string; detail: string; supplierId?: number; companyId?: number }>;
      futureVoucherIds: number[];
      missingSupplierIds: number[];
      closedCompanyIds: number[];
      reviewRequired: string[];
    };
  };
};
type Preview = {
  digest: string;
  data: {
    baselineDigest: string;
    unresolvedSourceSupplierIds: number[];
    heldSourceSupplierIds: number[];
    projection: {
      before: string;
      after: string;
      difference: string;
      targetRows: Array<{
        targetSupplierId: number | null;
        createdFromSupplierId: number | null;
        before: string;
        incoming: string;
        projectedAfter: string;
      }>;
    };
    postingAuthorized: false;
  };
};

function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function signed(value: string) {
  return value.startsWith("-") ? `${value.slice(1)} Cr` : value === "0.00" ? value : `${value} Dr`;
}

export function PropertiesCutoverAuditPanel({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { selectedCompany } = useCompany();
  const [detailed, setDetailed] = useState(false);
  if (selectedCompany?.role !== "Developer" || selectedCompany.id !== companyId) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {detailed ? "Detailed accounting review" : "Recommended compact review"}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => setDetailed((v) => !v)}>
          {detailed ? "Return to quick review" : "Open detailed/manual review"}
        </Button>
      </div>
      {detailed ? (
        <DetailedPropertiesCutoverAuditPanel companyId={companyId} erpCompanyId={erpCompanyId} />
      ) : (
        <PropertiesQuickCutoverReview
          key={companyId + ":" + erpCompanyId}
          companyId={companyId}
          erpCompanyId={erpCompanyId}
        />
      )}
    </div>
  );
}

function DetailedPropertiesCutoverAuditPanel({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { selectedCompany } = useCompany();
  const [asOf, setAsOf] = useState(getAppDate());
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [draft, setDraft] = useState<Record<number, Mapping>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [reviewAttested, setReviewAttested] = useState(false);
  const [frozenReview, setFrozenReview] = useState<{ digest: string; data: unknown } | null>(null);
  const [otwReview, setOtwReview] = useState<TestOtwReview | null>(null);
  const [parentReview, setParentReview] = useState<TestParentReview | null>(null);
  const capture = useMutation({
    mutationFn: async () => {
      const response = await apiRequest(
        "GET",
        `${API}/cutover-baseline?erpCompanyId=${erpCompanyId}&asOf=${encodeURIComponent(asOf)}`
      );
      const result = (await response.json()) as Baseline;
      if (
        result.data.propertiesCompanyId !== companyId ||
        result.data.erpCompanyId !== erpCompanyId ||
        result.data.asOf !== asOf
      ) {
        throw new Error("Company or audit date changed. Capture again.");
      }
      return result;
    },
    onMutate: () => {
      setError("");
      setBaseline(null);
      setPreview(null);
      setOtwReview(null);
      setParentReview(null);
      setDraft({});
      setPage(0);
      setReviewAttested(false);
      setFrozenReview(null);
    },
    onSuccess: setBaseline,
    onError: (e: Error) => setError(e.message),
  });
  const verify = useMutation({
    mutationFn: async () => {
      if (!baseline) throw new Error("Capture a baseline first");
      const response = await apiRequest("POST", `${API}/cutover-mapping-preview`, {
        erpCompanyId,
        asOf: baseline.data.asOf,
        baselineDigest: baseline.digest,
        mappings: Object.values(draft),
      });
      const result = (await response.json()) as Preview;
      if (result.data.baselineDigest !== baseline.digest || result.data.postingAuthorized !== false)
        throw new Error("Unexpected preview");
      return result;
    },
    onMutate: () => {
      setError("");
      setPreview(null);
      setOtwReview(null);
      setFrozenReview(null);
    },
    onSuccess: setPreview,
    onError: (e: Error) => setError(e.message),
  });
  const freeze = useMutation({
    mutationFn: async () => {
      if (!baseline || !reviewAttested || !preview || preview.data.unresolvedSourceSupplierIds.length)
        throw new Error("Review every disposition before freezing");
      const review = baseline.data.phase2Review;
      const response = await apiRequest("POST", `${API}/phase2-review-freeze`, {
        erpCompanyId,
        asOf: baseline.data.asOf,
        baselineDigest: baseline.digest,
        mappings: Object.values(draft),
        parentReviews: review.parentReview.map((p) => ({
          poId: p.poId,
          action: p.status === "held" ? "hold" : "retain-proof",
          voucherId: p.status === "held" ? null : p.parentVoucherId,
          receivableAccountId: p.status === "held" ? null : p.parentReceivableAccountId,
          evidence:
            p.status === "held"
              ? p.heldReasons.join("; ")
              : "Unique original journal evidence in baseline " + baseline.digest,
        })),
        creditReviews: review.creditReview.map((p) => ({
          companyId: p.companyId,
          action: p.heldReasons.length ? "hold" : "retain-pair",
          receivableAccountId: p.heldReasons.length ? null : p.originalParentReceivableAccountId,
          evidence: p.heldReasons.length
            ? p.heldReasons.join("; ")
            : "Original account links and journal evidence in baseline " + baseline.digest,
        })),
      });
      const result = await response.json();
      if (
        result.data?.baselineDigest !== baseline.digest ||
        result.data?.financialPostingAuthorized !== false ||
        result.data?.productionActivationAuthorized !== false
      )
        throw new Error("Unexpected frozen review");
      return result as { digest: string; data: unknown };
    },
    onMutate: () => {
      setError("");
      setFrozenReview(null);
    },
    onSuccess: setFrozenReview,
    onError: (e: Error) => setError(e.message),
  });
  if (selectedCompany?.role !== "Developer" || selectedCompany.id !== companyId) return null;
  const busy = capture.isPending || verify.isPending || freeze.isPending;
  const rows = baseline?.data.analysis.supplierRows.filter((row) => row.ownerCompanyId === erpCompanyId) ?? [];
  const targets =
    baseline?.data.documents.supplierMasters.filter((s) => s.companyId === companyId && s.active && !s.deleted) ?? [];
  const allSource = new Map(baseline?.data.documents.supplierMasters.map((s) => [s.id, s]));
  const setMapping = (id: number, action: string) => {
    setPreview(null);
    setOtwReview(null);
    setFrozenReview(null);
    setReviewAttested(false);
    setDraft((old) => {
      const next = { ...old };
      if (!action) {
        delete next[id];
        return next;
      }
      next[id] = {
        sourceSupplierId: id,
        action: action === "create" || action === "hold" ? action : "merge",
        targetSupplierId: action.startsWith("merge:") ? Number(action.slice(6)) : null,
        evidence: old[id]?.evidence ?? "",
      };
      return next;
    });
  };
  return (
    <Card id="properties-cutover-phase2" className="scroll-mt-24" data-testid="properties-cutover-phase2-audit">
      <CardHeader>
        <CardTitle>Phase 2 — historical audit and mapping</CardTitle>
        <CardDescription>
          Read-only evidence and previews. A separate explicitly enabled Phase 6 action is restricted to an isolated
          test database.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Audit date
            <input
              className="block rounded-md border border-input bg-background px-3 py-2"
              type="date"
              value={asOf}
              disabled={busy}
              onChange={(e) => {
                setAsOf(e.target.value);
                setBaseline(null);
                setDraft({});
                setPreview(null);
                setOtwReview(null);
                setParentReview(null);
                setPage(0);
                setFrozenReview(null);
                setReviewAttested(false);
              }}
            />
          </label>
          <Button type="button" disabled={busy || !asOf} onClick={() => capture.mutate()}>
            {capture.isPending ? "Capturing evidence…" : "Capture accounting baseline"}
          </Button>
          {baseline && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => downloadJson(`properties-cutover-${erpCompanyId}-${baseline.data.asOf}.json`, baseline)}
            >
              Download baseline JSON
            </Button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {baseline && (
          <>
            <p className="break-all text-xs text-muted-foreground">SHA-256: {baseline.digest}</p>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p>
                Suppliers: {rows.length} · PO records: {baseline.data.documents.pos.length}
              </p>
              <p>
                Original vouchers: {baseline.data.documents.voucherRows.length} · Entries:{" "}
                {baseline.data.documents.entries.length}
              </p>
              <p>
                OTW review: {baseline.data.analysis.containers.filter((c) => c.scope === "otw-review").length} ·
                History-only: {baseline.data.analysis.containers.filter((c) => c.scope === "history-only").length}
              </p>
              <p>
                Balance / FX issues: {baseline.data.analysis.issues.length} · Duplicate identity candidates:{" "}
                {baseline.data.analysis.duplicateIdentityCandidates.length}
              </p>
              <p>
                Recorded old parent journals:{" "}
                {baseline.data.analysis.parentLinks.filter((p) => p.status === "recorded").length} · Future vouchers:{" "}
                {baseline.data.analysis.futureVoucherIds.length}
              </p>
              <p>
                Missing supplier masters: {baseline.data.analysis.missingSupplierIds.length} · Closed companies:{" "}
                {baseline.data.analysis.closedCompanyIds.length}
              </p>
            </div>
            {baseline.data.analysis.historicalOtwGroupPreflight && (
              <div className="space-y-2 rounded-md border p-3" data-testid="historical-otw-group-preflight">
                <h3 className="font-medium">Phase 4 — group OTW accounting evidence</h3>
                <p className="text-sm text-muted-foreground">
                  Includes other-company POs using this source company's suppliers. Periodic and missing GIT journals
                  are review evidence, not permission to create capitalization entries. All rows remain unposted.
                </p>
                <div className="overflow-x-auto">
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow>
                        {[
                          "Company ID",
                          "OTW containers",
                          "POs",
                          "Foreign supplier",
                          "Parent freight",
                          "Periodic review",
                          "Missing/conflicting GIT",
                          "Missing parent proof",
                          "History/linked",
                        ].map((label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {baseline.data.analysis.historicalOtwGroupPreflight.companies.map((row) => (
                        <TableRow key={row.companyId}>
                          <TableCell>{row.companyId}</TableCell>
                          <TableCell>{row.containers}</TableCell>
                          <TableCell>{row.purchaseOrders}</TableCell>
                          <TableCell>{row.foreignSupplierPos}</TableCell>
                          <TableCell>{row.parentPaidFreightPos}</TableCell>
                          <TableCell>{row.legacyPeriodicPos}</TableCell>
                          <TableCell>{row.missingOrConflictingGitPos}</TableCell>
                          <TableCell>{row.foreignSupplierWithoutRecordedParentPos}</TableCell>
                          <TableCell>{row.historyOnlyOrLinked}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
            {baseline.data.phase2Review && (
              <div className="space-y-2 rounded-md border p-3">
                <p className="font-medium">Phase 2 — evidence-based review proposals</p>
                <p className="text-sm">
                  Separate create:{" "}
                  {baseline.data.phase2Review.supplierReview.filter((r) => r.proposedAction === "create").length} ·
                  Hold: {baseline.data.phase2Review.supplierReview.filter((r) => r.proposedAction === "hold").length} ·
                  Original parent matches:{" "}
                  {baseline.data.phase2Review.parentReview.filter((r) => r.status !== "held").length} /{" "}
                  {baseline.data.phase2Review.parentReview.length}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setDraft(
                      Object.fromEntries(
                        baseline.data.phase2Review.supplierReview.map((r) => [
                          r.sourceSupplierId,
                          {
                            sourceSupplierId: r.sourceSupplierId,
                            action: r.proposedAction,
                            targetSupplierId: null,
                            evidence: [r.evidence, ...r.identityReviewReasons, ...r.financialHolds].join("; "),
                          },
                        ])
                      )
                    );
                    setPreview(null);
                    setOtwReview(null);
                    setFrozenReview(null);
                    setReviewAttested(false);
                  }}
                >
                  Load review proposals
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    downloadJson(`properties-phase2-evidence-${erpCompanyId}.json`, {
                      baselineDigest: baseline.digest,
                      ...baseline.data.phase2Review,
                    })
                  }
                >
                  Download parent, supplier and credit evidence
                </Button>
                <details>
                  <summary className="cursor-pointer text-sm">Former credit pairs</summary>
                  {baseline.data.phase2Review.creditReview.map((r) => (
                    <p key={r.companyId} className="text-sm">
                      Company #{r.companyId}: child #{r.childCreditAccountId ?? "—"} ↔ Hadi #
                      {r.originalParentReceivableAccountId ?? "—"}{" "}
                      {r.reciprocalSamePair
                        ? "(reciprocal links retained)"
                        : r.missingDurableLink
                          ? "(missing durable link)"
                          : ""}{" "}
                      {r.heldReasons.join("; ")}
                    </p>
                  ))}
                </details>
                <details>
                  <summary className="cursor-pointer text-sm">OTW historical parent evidence</summary>
                  {baseline.data.phase2Review.parentReview
                    .filter((r) => r.otw)
                    .map((r) => (
                      <p key={r.poId} className="text-sm">
                        PO #{r.poId} · {r.containerNumber}: {r.status}, original voucher #{r.parentVoucherId ?? "—"},
                        receivable #{r.parentReceivableAccountId ?? "—"}{" "}
                        {r.localCorrectionReviewRequired ? "(correction chain review required)" : ""}{" "}
                        {r.heldReasons.join("; ")}
                      </p>
                    ))}
                </details>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Match suggestions are not approvals. Every merge/create/hold requires documentary evidence. All proposed
              transfers remain unposted.
            </p>
            <div className="overflow-x-auto">
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    {["Source supplier", "Group balance", "Candidate IDs", "Decision", "Evidence reference"].map(
                      (label) => (
                        <TableHead key={label}>{label}</TableHead>
                      )
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(page * 50, (page + 1) * 50).map((row) => {
                    const mapping = draft[row.supplierId];
                    const heldOnly =
                      baseline.data.analysis.internalSupplierIds.includes(row.supplierId) ||
                      allSource.get(row.supplierId)?.deleted;
                    const value =
                      mapping?.action === "merge" ? `merge:${mapping.targetSupplierId}` : (mapping?.action ?? "");
                    return (
                      <TableRow key={row.supplierId}>
                        <TableCell>
                          {row.code} — {row.name}
                          {heldOnly ? " (hold for separate review)" : ""}
                        </TableCell>
                        <TableCell>{signed(row.total)}</TableCell>
                        <TableCell>
                          {row.matchCandidates
                            .map((m) => `#${m.supplierId}: ${m.reason}${m.conflictingTaxIds ? " (conflict)" : ""}`)
                            .join("; ") || "None"}
                        </TableCell>
                        <TableCell>
                          <select
                            aria-label={`Mapping for ${row.name}`}
                            className="max-w-56 rounded-md border border-input bg-background p-2"
                            disabled={busy}
                            value={value}
                            onChange={(e) => setMapping(row.supplierId, e.target.value)}
                          >
                            <option value="">Unreviewed</option>
                            <option value="hold">Hold</option>
                            {!heldOnly && (
                              <>
                                <option value="create">Create supplier</option>
                                {targets.map((s) => (
                                  <option key={s.id} value={`merge:${s.id}`}>
                                    Merge: {s.code} — {s.name}
                                  </option>
                                ))}
                              </>
                            )}
                          </select>
                        </TableCell>
                        <TableCell>
                          <input
                            aria-label={`Evidence for ${row.name}`}
                            className="rounded-md border border-input bg-background p-2"
                            disabled={!mapping || busy}
                            maxLength={1000}
                            value={mapping?.evidence ?? ""}
                            onChange={(e) => {
                              setPreview(null);
                              setOtwReview(null);
                              setFrozenReview(null);
                              setReviewAttested(false);
                              const evidence = e.target.value;
                              setDraft((old) => ({ ...old, [row.supplierId]: { ...old[row.supplierId], evidence } }));
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                type="button"
                disabled={page === 0 || busy}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                type="button"
                disabled={(page + 1) * 50 >= rows.length || busy}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
              <span className="text-sm">
                {Object.keys(draft).length} / {rows.length} decisions
              </span>
              <Button
                type="button"
                disabled={busy || !Object.keys(draft).length || Object.values(draft).some((m) => !m.evidence.trim())}
                onClick={() => verify.mutate()}
              >
                {verify.isPending ? "Rechecking evidence…" : "Verify mapping and balances"}
              </Button>
            </div>
            {preview && (
              <div className="space-y-2 rounded-md border p-3">
                <p className="font-medium">
                  Projected external supplier total: {signed(preview.data.projection.before)} →{" "}
                  {signed(preview.data.projection.after)}
                </p>
                <p>
                  Difference: {preview.data.projection.difference} · Unreviewed:{" "}
                  {preview.data.unresolvedSourceSupplierIds.length} · Held: {preview.data.heldSourceSupplierIds.length}
                </p>
                <p className="break-all text-xs">Mapping SHA-256: {preview.digest}</p>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => downloadJson(`properties-cutover-mapping-${erpCompanyId}.json`, preview)}
                >
                  Download verified mapping preview
                </Button>
                {baseline.data.phase2Review && !preview.data.unresolvedSourceSupplierIds.length && (
                  <div className="space-y-2">
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={reviewAttested}
                        disabled={busy}
                        onChange={(e) => {
                          setReviewAttested(e.target.checked);
                          setFrozenReview(null);
                        }}
                      />
                      I reviewed all supplier decisions and the complete parent/credit evidence download; retain exact
                      matches, hold unresolved history. This does not authorize posting or waive holds.
                    </label>
                    <Button type="button" disabled={busy || !reviewAttested} onClick={() => freeze.mutate()}>
                      Freeze and recheck Phase 2 review
                    </Button>
                  </div>
                )}
                {frozenReview && (
                  <>
                    <p className="break-all text-xs">
                      Frozen review SHA-256: {frozenReview.digest} — no posting authority.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => downloadJson(`properties-phase2-frozen-${erpCompanyId}.json`, frozenReview)}
                    >
                      Download frozen review manifest
                    </Button>
                  </>
                )}
              </div>
            )}
            <div id="properties-cutover-phase3" className="scroll-mt-24">
              {preview ? (
                <SupplierTransferPreviewPanel
                  key={preview.digest}
                  onTestReview={setOtwReview}
                  companyId={companyId}
                  erpCompanyId={erpCompanyId}
                  asOf={baseline.data.asOf}
                  baselineDigest={baseline.digest}
                  mappings={Object.values(draft)}
                  candidates={baseline.data.analysis.historicalOtwGroupPreflight.rows.map((c) => ({
                    containerId: c.containerId,
                    containerNumber: c.containerNumber,
                    companyId: c.companyId,
                    scope: c.historyOnly
                      ? "history-only"
                      : c.alreadyLinked
                        ? "already-linked"
                        : c.mixedOrMultiplePos
                          ? "mixed-or-closed-po"
                          : "otw-review",
                    cost: baseline.data.documents.physical.find((p) => p.id === c.containerId)?.grandTotal ?? null,
                  }))}
                />
              ) : (
                <>
                  <section className="space-y-2 rounded-md border p-4">
                    <h3 className="font-semibold">Phase 3 — supplier history and balance transfer</h3>
                    <p className="text-sm">
                      Locked until Phase 2 mapping and balances have been verified. Complete the supplier decisions
                      above and verify them to open this preview.
                    </p>
                    <Button
                      type="button"
                      disabled={
                        busy || !Object.keys(draft).length || Object.values(draft).some((m) => !m.evidence.trim())
                      }
                      onClick={() => verify.mutate()}
                    >
                      {verify.isPending ? "Rechecking evidence…" : "Verify mapping and balances"}
                    </Button>
                  </section>
                  <section className="mt-3 space-y-2 rounded-md border p-4 scroll-mt-24" id="properties-cutover-phase4">
                    <h3 className="font-semibold">Phase 4 — Transfer existing OTW containers at cost</h3>
                    <p className="text-sm">Locked until the Phase 3 supplier transfer journals have been previewed.</p>
                  </section>
                </>
              )}
            </div>
            <div id="properties-cutover-phase5" className="scroll-mt-24">
              <PropertiesParentCutoverPreviewPanel
                key={baseline.digest}
                onTestReview={setParentReview}
                baselineDigest={baseline.digest}
                asOf={baseline.data.asOf}
                formerParentId={erpCompanyId}
                propertiesId={companyId}
                topology={baseline.data.topology}
                settings={baseline.data.documents.settings}
                ledgers={baseline.data.documents.ledgerMasters}
              />
            </div>
            {baseline.data.analysis.reviewRequired.map((warning) => (
              <p key={warning} className="text-sm text-muted-foreground">
                {warning}
              </p>
            ))}
          </>
        )}
        <PropertiesTestCutoverPanel
          key={erpCompanyId + ":" + asOf + ":" + (baseline?.digest ?? "none")}
          erpCompanyId={erpCompanyId}
          asOf={baseline?.data.asOf ?? asOf}
          baselineDigest={baseline?.digest}
          otw={otwReview}
          parent={parentReview}
          phase2Frozen={!!frozenReview}
          mappingVerified={!!preview}
        />
      </CardContent>
    </Card>
  );
}
