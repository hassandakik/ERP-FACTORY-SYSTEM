import { DataTable } from "@/components/ui/data-table";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCompany } from "@/contexts/CompanyContext";
import { SupplierTransferPreviewPanel } from "./SupplierTransferPreviewPanel";
import { PropertiesParentCutoverPreviewPanel } from "./PropertiesParentCutoverPreviewPanel";
import { PropertiesTestCutoverPanel } from "./PropertiesTestCutoverPanel";
import { PropertiesQuickCutoverReview } from "./PropertiesQuickCutoverReview";
import { type CutoverBaseline } from "./PropertiesCutoverAuditTypes";
import { usePropertiesCutoverAudit } from "./usePropertiesCutoverAudit";
import {
  CutoverBaselineSummary,
  CutoverCaptureControls,
  CutoverMappingPreview,
  CutoverPhase3Locked,
  SupplierMappingActions,
  Phase2ReviewProposals,
  historicalOtwCandidates,
} from "./PropertiesCutoverPhase2Sections";
import { SupplierMappingTable } from "./PropertiesCutoverMappingTable";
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
            <SupplierMappingActions audit={audit} rowCount={rows.length} verifyDisabled={verifyDisabled} />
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
