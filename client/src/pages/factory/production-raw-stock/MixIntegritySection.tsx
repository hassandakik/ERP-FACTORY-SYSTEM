import { ChevronDown, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MixIntegrityAuditControls } from "./MixIntegrityAuditControls";
import { MixIntegrityAuditResults } from "./MixIntegrityAuditResults";
import type { MixIntegrityAudits } from "./useMixIntegrityAudits";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** Every mix check and audit file in one place, folded away until needed. Problems show on the closed bar. */
export function MixIntegritySection({ audits }: { audits: MixIntegrityAudits }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  if (!audits.canAuditHistoricalMixes) return null;
  const critical = audits.phase7Monitor?.summary?.critical ?? 0;
  return (
    <details className="group border-t" data-testid="mix-integrity-section">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5 [&::-webkit-details-marker]:hidden">
        <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t("factory-raw.checksAndAuditFiles")}</span>
          <span className="block text-xs text-muted-foreground">{t("factory-raw.checksAndAuditFilesHint")}</span>
        </span>
        {critical > 0 && (
          <Badge variant="destructive">
            {t("factory-raw.criticalFindings")}: {critical}
          </Badge>
        )}
        {audits.phase7Monitor?.stale && <Badge variant="warning">{t("factory-raw.automaticCheckOverdue")}</Badge>}
        <ChevronDown
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 p-4 pt-0 sm:px-5 sm:pb-5">
        <MixIntegrityAuditResults audits={audits} />
        <MixIntegrityAuditControls audits={audits} />
      </div>
    </details>
  );
}
