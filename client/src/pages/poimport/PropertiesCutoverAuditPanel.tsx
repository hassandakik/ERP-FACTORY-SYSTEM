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

type Supplier = { id: number; companyId: number; name: string; code: string; active: boolean; deleted: boolean };
type Mapping = { sourceSupplierId: number; action: "merge" | "create" | "hold"; targetSupplierId: number | null; evidence: string };
type Baseline = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    asOf: string;
    affectedCompanyIds: number[];
    topology: Array<{id:number;name:string;companyType:string;active:boolean;baseCurrency:string|null;parentCompanyId:number|null}>;
    documents: { settings:Array<{companyId:number;parentCreditAccountId:number|null}>; ledgerMasters:Array<{id:number;companyId:number;name:string;accountType:string;active:boolean;deletedAt:unknown;openingBalance:string|null}>; supplierMasters: Supplier[]; voucherRows: unknown[]; entries: unknown[]; pos: unknown[]; physical: Array<{id:number;grandTotal:string|null}> };
    analysis: {
      supplierRows: Array<{ supplierId: number; ownerCompanyId: number; name: string; code: string; total: string; matchCandidates: Array<{ supplierId: number; reason: string; conflictingTaxIds: boolean }> }>;
      containers: Array<{ containerId:number;containerNumber:string|null;scope:string }>;
      internalSupplierIds: number[];
      historicalOtwGroupPreflight: {
        rows:Array<{containerId:number;containerNumber:string;companyId:number;historyOnly:boolean;alreadyLinked:boolean;mixedOrMultiplePos:boolean}>;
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
    projection: { before: string; after: string; difference: string; targetRows: Array<{ targetSupplierId: number | null; createdFromSupplierId: number | null; before: string; incoming: string; projectedAfter: string }> };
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
  const [asOf, setAsOf] = useState(getAppDate());
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [draft, setDraft] = useState<Record<number, Mapping>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const capture = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("GET", `${API}/cutover-baseline?erpCompanyId=${erpCompanyId}&asOf=${encodeURIComponent(asOf)}`);
      const result = (await response.json()) as Baseline;
      if (result.data.propertiesCompanyId !== companyId || result.data.erpCompanyId !== erpCompanyId || result.data.asOf !== asOf) {
        throw new Error("Company or audit date changed. Capture again.");
      }
      return result;
    },
    onMutate: () => { setError(""); setBaseline(null); setPreview(null); setDraft({}); setPage(0); },
    onSuccess: setBaseline,
    onError: (e: Error) => setError(e.message),
  });
  const verify = useMutation({
    mutationFn: async () => {
      if (!baseline) throw new Error("Capture a baseline first");
      const response = await apiRequest("POST", `${API}/cutover-mapping-preview`, {
        erpCompanyId, asOf: baseline.data.asOf, baselineDigest: baseline.digest, mappings: Object.values(draft),
      });
      const result = (await response.json()) as Preview;
      if (result.data.baselineDigest !== baseline.digest || result.data.postingAuthorized !== false) throw new Error("Unexpected preview");
      return result;
    },
    onMutate: () => { setError(""); setPreview(null); },
    onSuccess: setPreview,
    onError: (e: Error) => setError(e.message),
  });
  if (selectedCompany?.role !== "Developer" || selectedCompany.id !== companyId) return null;
  const busy = capture.isPending || verify.isPending;
  const rows = baseline?.data.analysis.supplierRows.filter((row) => row.ownerCompanyId === erpCompanyId) ?? [];
  const targets = baseline?.data.documents.supplierMasters.filter((s) => s.companyId === companyId && s.active && !s.deleted) ?? [];
  const allSource = new Map(baseline?.data.documents.supplierMasters.map((s) => [s.id, s]));
  const setMapping = (id: number, action: string) => {
    setPreview(null);
    setDraft((old) => {
      const next = { ...old };
      if (!action) { delete next[id]; return next; }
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
    <Card data-testid="properties-cutover-phase2-audit">
      <CardHeader>
        <CardTitle>Phase 2 — historical audit and mapping</CardTitle>
        <CardDescription>Read-only, all-company evidence. Download securely; original financial records are never changed by this tool.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">Audit date
            <input className="block rounded-md border border-input bg-background px-3 py-2" type="date" value={asOf} disabled={busy}
              onChange={(e) => { setAsOf(e.target.value); setBaseline(null); setDraft({}); setPreview(null); setPage(0); }} />
          </label>
          <Button type="button" disabled={busy || !asOf} onClick={() => capture.mutate()}>
            {capture.isPending ? "Capturing evidence…" : "Capture accounting baseline"}
          </Button>
          {baseline && <Button type="button" variant="outline" disabled={busy} onClick={() => downloadJson(`properties-cutover-${erpCompanyId}-${baseline.data.asOf}.json`, baseline)}>Download baseline JSON</Button>}
        </div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {baseline && (
          <>
            <p className="break-all text-xs text-muted-foreground">SHA-256: {baseline.digest}</p>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p>Suppliers: {rows.length} · PO records: {baseline.data.documents.pos.length}</p>
              <p>Original vouchers: {baseline.data.documents.voucherRows.length} · Entries: {baseline.data.documents.entries.length}</p>
              <p>OTW review: {baseline.data.analysis.containers.filter((c) => c.scope === "otw-review").length} · History-only: {baseline.data.analysis.containers.filter((c) => c.scope === "history-only").length}</p>
              <p>Balance / FX issues: {baseline.data.analysis.issues.length} · Duplicate identity candidates: {baseline.data.analysis.duplicateIdentityCandidates.length}</p>
              <p>Recorded old parent journals: {baseline.data.analysis.parentLinks.filter((p) => p.status === "recorded").length} · Future vouchers: {baseline.data.analysis.futureVoucherIds.length}</p>
              <p>Missing supplier masters: {baseline.data.analysis.missingSupplierIds.length} · Closed companies: {baseline.data.analysis.closedCompanyIds.length}</p>
            </div>
            {baseline.data.analysis.historicalOtwGroupPreflight && (
              <div className="space-y-2 rounded-md border p-3" data-testid="historical-otw-group-preflight">
                <h3 className="font-medium">Phase 4 — group OTW accounting evidence</h3>
                <p className="text-sm text-muted-foreground">
                  Includes other-company POs using this source company's suppliers. Periodic and missing GIT journals are review evidence, not permission to create capitalization entries. All rows remain unposted.
                </p>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow>{["Company ID", "OTW containers", "POs", "Foreign supplier", "Parent freight", "Periodic review", "Missing/conflicting GIT", "Missing parent proof", "History/linked"].map((label) => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
                    <TableBody>{baseline.data.analysis.historicalOtwGroupPreflight.companies.map((row) => (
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
                    ))}</TableBody>
                  </Table>
                </div>
              </div>
            )}
            <p className="text-sm text-muted-foreground">Match suggestions are not approvals. Every merge/create/hold requires documentary evidence. All proposed transfers remain unposted.</p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>{["Source supplier", "Group balance", "Candidate IDs", "Decision", "Evidence reference"].map((label) => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
                <TableBody>
                  {rows.slice(page * 50, (page + 1) * 50).map((row) => {
                    const mapping = draft[row.supplierId];
                    const heldOnly = baseline.data.analysis.internalSupplierIds.includes(row.supplierId) || allSource.get(row.supplierId)?.deleted;
                    const value = mapping?.action === "merge" ? `merge:${mapping.targetSupplierId}` : mapping?.action ?? "";
                    return <TableRow key={row.supplierId}>
                      <TableCell>{row.code} — {row.name}{heldOnly ? " (hold for separate review)" : ""}</TableCell>
                      <TableCell>{signed(row.total)}</TableCell>
                      <TableCell>{row.matchCandidates.map((m) => `#${m.supplierId}: ${m.reason}${m.conflictingTaxIds ? " (conflict)" : ""}`).join("; ") || "None"}</TableCell>
                      <TableCell><select aria-label={`Mapping for ${row.name}`} className="max-w-56 rounded-md border border-input bg-background p-2" disabled={busy} value={value} onChange={(e) => setMapping(row.supplierId, e.target.value)}>
                        <option value="">Unreviewed</option><option value="hold">Hold</option>
                        {!heldOnly && <><option value="create">Create supplier</option>{targets.map((s) => <option key={s.id} value={`merge:${s.id}`}>Merge: {s.code} — {s.name}</option>)}</>}
                      </select></TableCell>
                      <TableCell><input aria-label={`Evidence for ${row.name}`} className="rounded-md border border-input bg-background p-2" disabled={!mapping || busy} maxLength={1000} value={mapping?.evidence ?? ""} onChange={(e) => { setPreview(null); const evidence = e.target.value; setDraft((old) => ({ ...old, [row.supplierId]: { ...old[row.supplierId], evidence } })); }} /></TableCell>
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" type="button" disabled={page === 0 || busy} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="outline" type="button" disabled={(page + 1) * 50 >= rows.length || busy} onClick={() => setPage((p) => p + 1)}>Next</Button>
              <span className="text-sm">{Object.keys(draft).length} / {rows.length} decisions</span>
              <Button type="button" disabled={busy || !Object.keys(draft).length || Object.values(draft).some((m) => !m.evidence.trim())} onClick={() => verify.mutate()}>
                {verify.isPending ? "Rechecking evidence…" : "Verify mapping and balances"}
              </Button>
            </div>
            {preview && <div className="space-y-2 rounded-md border p-3">
              <p className="font-medium">Projected external supplier total: {signed(preview.data.projection.before)} → {signed(preview.data.projection.after)}</p>
              <p>Difference: {preview.data.projection.difference} · Unreviewed: {preview.data.unresolvedSourceSupplierIds.length} · Held: {preview.data.heldSourceSupplierIds.length}</p>
              <p className="break-all text-xs">Mapping SHA-256: {preview.digest}</p>
              <Button variant="outline" type="button" onClick={() => downloadJson(`properties-cutover-mapping-${erpCompanyId}.json`, preview)}>Download verified mapping preview</Button>
            </div>}
            {preview && <SupplierTransferPreviewPanel key={preview.digest} companyId={companyId} erpCompanyId={erpCompanyId} asOf={baseline.data.asOf} baselineDigest={baseline.digest} mappings={Object.values(draft)} candidates={baseline.data.analysis.historicalOtwGroupPreflight.rows.map(c=>({containerId:c.containerId,containerNumber:c.containerNumber,companyId:c.companyId,scope:c.historyOnly?"history-only":c.alreadyLinked?"already-linked":c.mixedOrMultiplePos?"mixed-or-closed-po":"otw-review",cost:baseline.data.documents.physical.find(p=>p.id===c.containerId)?.grandTotal??null}))} />}
            <PropertiesParentCutoverPreviewPanel key={baseline.digest} baselineDigest={baseline.digest} asOf={baseline.data.asOf} formerParentId={erpCompanyId} propertiesId={companyId} topology={baseline.data.topology} settings={baseline.data.documents.settings} ledgers={baseline.data.documents.ledgerMasters}/>
            {baseline.data.analysis.reviewRequired.map((warning) => <p key={warning} className="text-sm text-muted-foreground">{warning}</p>)}
          </>
        )}
      </CardContent>
    </Card>
  );
}
