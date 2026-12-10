import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { SupplierTransferPreviewPanel } from "./SupplierTransferPreviewPanel";
import { PropertiesParentCutoverPreviewPanel } from "./PropertiesParentCutoverPreviewPanel";
import { PropertiesTestCutoverPanel } from "./PropertiesTestCutoverPanel";
import { PropertiesQuickCutoverReview } from "./PropertiesQuickCutoverReview";
import { signed, type CutoverBaseline } from "./PropertiesCutoverAuditTypes";
import { usePropertiesCutoverAudit, type PropertiesCutoverAuditState } from "./usePropertiesCutoverAudit";
import {
  CutoverBaselineSummary,
  CutoverCaptureControls,
  CutoverMappingPreview,
  CutoverPhase3Locked,
  SupplierMappingPager,
  Phase2ReviewProposals,
  historicalOtwCandidates,
} from "./PropertiesCutoverPhase2Sections";

export function PropertiesCutoverAuditPanel({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { selectedCompany } = useCompany();
  const [detailed, setDetailed] = useState(false);
  if (!hasRolePermission(selectedCompany?.role, "system.developer") || selectedCompany?.id !== companyId) return null;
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

function GroupPreflightTable({
  preflight,
}: {
  preflight: CutoverBaseline["data"]["analysis"]["historicalOtwGroupPreflight"];
}) {
  return (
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
        {preflight.companies.map((row) => (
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
  );
}

function SupplierMappingTable({
  audit,
  baseline,
  rows,
  companyId,
}: {
  audit: PropertiesCutoverAuditState;
  baseline: CutoverBaseline;
  rows: CutoverBaseline["data"]["analysis"]["supplierRows"];
  companyId: number;
}) {
  const { draft, page, busy } = audit;
  const targets = baseline.data.documents.supplierMasters.filter(
    (s) => s.companyId === companyId && s.active && !s.deleted
  );
  const allSource = new Map(baseline.data.documents.supplierMasters.map((s) => [s.id, s]));
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          {["Source supplier", "Group balance", "Candidate IDs", "Decision", "Evidence reference"].map((label) => (
            <TableHead key={label}>{label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.slice(page * 50, (page + 1) * 50).map((row) => {
          const mapping = draft[row.supplierId];
          const heldOnly =
            baseline.data.analysis.internalSupplierIds.includes(row.supplierId) ||
            allSource.get(row.supplierId)?.deleted;
          const value = mapping?.action === "merge" ? `merge:${mapping.targetSupplierId}` : (mapping?.action ?? "");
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
                  onChange={(e) => audit.setMapping(row.supplierId, e.target.value)}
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
                  onChange={(e) => audit.setEvidence(row.supplierId, e.target.value)}
                />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function DetailedPropertiesCutoverAuditPanel({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { selectedCompany } = useCompany();
  const audit = usePropertiesCutoverAudit(companyId, erpCompanyId);
  const { asOf, baseline, draft, preview, busy } = audit;
  if (
    !selectedCompany ||
    !hasRolePermission(selectedCompany.role, "system.developer") ||
    selectedCompany.id !== companyId
  )
    return null;
  const rows = baseline?.data.analysis.supplierRows.filter((row) => row.ownerCompanyId === erpCompanyId) ?? [];
  const verifyDisabled = busy || !Object.keys(draft).length || Object.values(draft).some((m) => !m.evidence.trim());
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
        <CutoverCaptureControls audit={audit} erpCompanyId={erpCompanyId} />
        {baseline && (
          <>
            <CutoverBaselineSummary baseline={baseline} supplierCount={rows.length} />
            {baseline.data.analysis.historicalOtwGroupPreflight && (
              <div className="space-y-2 rounded-md border p-3" data-testid="historical-otw-group-preflight">
                <h3 className="font-medium">Phase 4 — group OTW accounting evidence</h3>
                <p className="text-sm text-muted-foreground">
                  Includes other-company POs using this source company's suppliers. Periodic and missing GIT journals
                  are review evidence, not permission to create capitalization entries. All rows remain unposted.
                </p>
                <div className="overflow-x-auto">
                  <GroupPreflightTable preflight={baseline.data.analysis.historicalOtwGroupPreflight} />
                </div>
              </div>
            )}
            {baseline.data.phase2Review && (
              <Phase2ReviewProposals
                baseline={baseline}
                busy={busy}
                erpCompanyId={erpCompanyId}
                onLoad={() => audit.loadProposals(baseline)}
              />
            )}
            <p className="text-sm text-muted-foreground">
              Match suggestions are not approvals. Every merge/create/hold requires documentary evidence. All proposed
              transfers remain unposted.
            </p>
            <div className="overflow-x-auto">
              <SupplierMappingTable audit={audit} baseline={baseline} rows={rows} companyId={companyId} />
            </div>
            <SupplierMappingPager audit={audit} rowCount={rows.length} verifyDisabled={verifyDisabled} />
            {preview && (
              <CutoverMappingPreview audit={audit} preview={preview} baseline={baseline} erpCompanyId={erpCompanyId} />
            )}
            <div id="properties-cutover-phase3" className="scroll-mt-24">
              {preview ? (
                <SupplierTransferPreviewPanel
                  key={preview.digest}
                  onTestReview={audit.setOtwReview}
                  companyId={companyId}
                  erpCompanyId={erpCompanyId}
                  asOf={baseline.data.asOf}
                  baselineDigest={baseline.digest}
                  mappings={Object.values(draft)}
                  candidates={historicalOtwCandidates(baseline)}
                />
              ) : (
                <CutoverPhase3Locked audit={audit} verifyDisabled={verifyDisabled} />
              )}
            </div>
            <div id="properties-cutover-phase5" className="scroll-mt-24">
              <PropertiesParentCutoverPreviewPanel
                key={baseline.digest}
                onTestReview={audit.setParentReview}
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
          otw={audit.otwReview}
          parent={audit.parentReview}
          phase2Frozen={!!audit.frozenReview}
          mappingVerified={!!preview}
        />
      </CardContent>
    </Card>
  );
}
