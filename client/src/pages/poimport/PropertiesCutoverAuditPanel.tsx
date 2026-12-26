import { DataTable } from "@/components/ui/data-table";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { poimportCatalog } from "@/i18n/catalog/poimport";

export function PropertiesCutoverAuditPanel({ companyId, erpCompanyId }: { companyId: number; erpCompanyId: number }) {
  const { t } = useModuleTranslation(poimportCatalog);
  const { selectedCompany } = useCompany();
  const [detailed, setDetailed] = useState(false);
  if (!hasRolePermission(selectedCompany?.role, "system.developer") || selectedCompany?.id !== companyId) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {detailed ? t("poimport.detailedAccountingReview") : t("poimport.recommendedCompactReview")}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => setDetailed((v) => !v)}>
          {detailed ? t("poimport.returnToQuickReview") : t("poimport.openDetailedManualReview")}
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
  const { t } = useModuleTranslation(poimportCatalog);
  return (
    <DataTable
      columns={[
        { id: "companyId", header: t("poimport.companyId"), value: (row) => row.companyId },
        { id: "containers", header: t("poimport.otwContainersHeading"), value: (row) => row.containers },
        { id: "purchaseOrders", header: t("poimport.purchaseOrdersShort"), value: (row) => row.purchaseOrders },
        { id: "foreignSupplierPos", header: t("poimport.foreignSupplier"), value: (row) => row.foreignSupplierPos },
        { id: "parentPaidFreightPos", header: t("poimport.parentFreight"), value: (row) => row.parentPaidFreightPos },
        { id: "legacyPeriodicPos", header: t("poimport.periodicReview"), value: (row) => row.legacyPeriodicPos },
        {
          id: "missingGit",
          header: t("poimport.missingConflictingGit"),
          value: (row) => row.missingOrConflictingGitPos,
        },
        {
          id: "missingParentProof",
          header: t("poimport.missingParentProof"),
          value: (row) => row.foreignSupplierWithoutRecordedParentPos,
        },
        { id: "historyOnly", header: t("poimport.historyLinked"), value: (row) => row.historyOnlyOrLinked },
      ]}
      rows={preflight.companies}
      rowKey={(row) => row.companyId}
    />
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
  const { t } = useModuleTranslation(poimportCatalog);
  const { draft, page, busy } = audit;
  const targets = baseline.data.documents.supplierMasters.filter(
    (s) => s.companyId === companyId && s.active && !s.deleted
  );
  const allSource = new Map(baseline.data.documents.supplierMasters.map((s) => [s.id, s]));
  return (
    <Table mobileLayout="cards">
      <TableHeader>
        <TableRow>
          <TableHead>{t("poimport.sourceSupplierHeading")}</TableHead>
          <TableHead>{t("poimport.groupBalance")}</TableHead>
          <TableHead>{t("poimport.candidateIds")}</TableHead>
          <TableHead>{t("poimport.decision")}</TableHead>
          <TableHead>{t("poimport.evidenceReference")}</TableHead>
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
                {heldOnly ? ` ${t("poimport.holdForSeparateReview")}` : ""}
              </TableCell>
              <TableCell>{signed(row.total)}</TableCell>
              <TableCell>
                {row.matchCandidates
                  .map((m) =>
                    m.conflictingTaxIds
                      ? t("poimport.taxConflict", { supplierId: m.supplierId, reason: m.reason })
                      : `#${m.supplierId}: ${m.reason}`
                  )
                  .join("; ") || t("poimport.none2")}
              </TableCell>
              <TableCell>
                <select
                  aria-label={t("poimport.mappingFor", { name: String(row.name) })}
                  className="max-w-56 rounded-md border border-input bg-background p-2"
                  disabled={busy}
                  value={value}
                  onChange={(e) => audit.setMapping(row.supplierId, e.target.value)}
                >
                  <option value="">{t("poimport.unreviewed")}</option>
                  <option value="hold">{t("poimport.hold")}</option>
                  {!heldOnly && (
                    <>
                      <option value="create">{t("poimport.createSupplier")}</option>
                      {targets.map((s) => (
                        <option key={s.id} value={`merge:${s.id}`}>
                          {t("poimport.merge", { code: String(s.code ?? ""), name: String(s.name ?? "") })}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </TableCell>
              <TableCell>
                <input
                  aria-label={t("poimport.evidenceFor", { name: String(row.name) })}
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
  const { t } = useModuleTranslation(poimportCatalog);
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
        <CardTitle>{t("poimport.phase2HistoricalAudit")}</CardTitle>
        <CardDescription>{t("poimport.readOnlyEvidenceAnd")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CutoverCaptureControls audit={audit} erpCompanyId={erpCompanyId} />
        {baseline && (
          <>
            <CutoverBaselineSummary baseline={baseline} supplierCount={rows.length} />
            {baseline.data.analysis.historicalOtwGroupPreflight && (
              <div className="space-y-2 rounded-md border p-3" data-testid="historical-otw-group-preflight">
                <h3 className="font-medium">{t("poimport.phase4GroupOtw")}</h3>
                <p className="text-sm text-muted-foreground">{t("poimport.includesOtherCompanyPos")}</p>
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
            <p className="text-sm text-muted-foreground">{t("poimport.matchSuggestionsAreNot")}</p>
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
