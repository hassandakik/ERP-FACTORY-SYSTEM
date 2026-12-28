import type { LucideIcon } from "lucide-react";
import { ChevronDown, Download, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MixIntegrityAudits } from "./useMixIntegrityAudits";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

interface AuditAction {
  testId: string;
  label: string;
  icon: LucideIcon;
  busy: boolean;
  run: () => Promise<void>;
}

function useMixCostActions(audits: MixIntegrityAudits): AuditAction[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      testId: "button-run-mix-historical-audit",
      label: t("factory-raw.auditAllBatches"),
      icon: ShieldCheck,
      busy: audits.isAuditingMixes,
      run: audits.handleRunHistoricalAudit,
    },
    {
      testId: "button-audit-mix-bale-gl",
      label: t("factory-raw.auditBaleGl"),
      icon: ShieldCheck,
      busy: audits.isAuditingDownstream,
      run: audits.handleRunDownstreamAudit,
    },
    {
      testId: "button-audit-mix-lifecycle",
      label: t("factory-raw.auditUsedKg"),
      icon: ShieldCheck,
      busy: audits.isAuditingLifecycle,
      run: audits.handleRunLifecycleAudit,
    },
    {
      testId: "button-download-mix-batch-audit",
      label: t("factory-raw.batchCsv"),
      icon: Download,
      busy: audits.auditExportLevel !== null,
      run: () => audits.handleDownloadHistoricalAudit("batches"),
    },
    {
      testId: "button-download-mix-source-audit",
      label: t("factory-raw.sourceCsv"),
      icon: Download,
      busy: audits.auditExportLevel !== null,
      run: () => audits.handleDownloadHistoricalAudit("sources"),
    },
    {
      testId: "button-export-mix-bale-gl-audit",
      label: t("factory-raw.baleGlCsv"),
      icon: Download,
      busy: audits.isExportingDownstream,
      run: audits.handleExportDownstreamAudit,
    },
    {
      testId: "button-export-mix-lifecycle-audit",
      label: t("factory-raw.lifecycleCsv"),
      icon: Download,
      busy: audits.isExportingLifecycle,
      run: audits.handleExportLifecycleAudit,
    },
  ];
}

function useProvenanceActions(audits: MixIntegrityAudits): AuditAction[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const download = (section: "stock" | "ownership" | "adjustments", label: string): AuditAction => ({
    testId: `button-export-mix-${section}-audit`,
    label,
    icon: Download,
    busy: audits.provenanceExport !== null,
    run: () => audits.handleDownloadProvenanceAudit(section),
  });
  return [
    {
      testId: "button-audit-mix-raw-provenance",
      label: t("factory-raw.auditRawStock"),
      icon: ShieldCheck,
      busy: audits.isAuditingProvenance,
      run: audits.handleRunProvenanceAudit,
    },
    download("stock", t("factory-raw.stockCsv")),
    download("ownership", t("factory-raw.ownerCsv")),
    download("adjustments", t("factory-raw.adjustmentsCsv")),
  ];
}

function AuditMenuGroup({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions: AuditAction[];
}) {
  return (
    <>
      <DropdownMenuLabel>
        {title}
        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{description}</span>
      </DropdownMenuLabel>
      {actions.map(({ testId, label, icon: Icon, busy, run }) => (
        <DropdownMenuItem key={testId} disabled={busy} onSelect={voidAsync(run)} data-testid={testId}>
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Icon className="h-4 w-4" aria-hidden="true" />
          )}
          {label}
        </DropdownMenuItem>
      ))}
    </>
  );
}

/** One menu that runs and downloads the read-only mix integrity audits. */
export function MixIntegrityAuditControls({ audits }: { audits: MixIntegrityAudits }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const mixCostActions = useMixCostActions(audits);
  const provenanceActions = useProvenanceActions(audits);
  if (!audits.canAuditHistoricalMixes) return null;
  const running = [...mixCostActions, ...provenanceActions].some((action) => action.busy);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="gap-2" data-testid="mix-audit-menu">
          {running ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          )}
          {running ? t("factory-raw.auditing") : t("factory-raw.auditTools")}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <AuditMenuGroup
          title={t("factory-raw.historicalMixCostIntegrity")}
          description={t("factory-raw.readOnlyAuditOf")}
          actions={mixCostActions}
        />
        <DropdownMenuSeparator />
        <AuditMenuGroup
          title={t("factory-raw.rawStockSupplierProvenance")}
          description={t("factory-raw.checksContainerOwnershipAdjust")}
          actions={provenanceActions}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
