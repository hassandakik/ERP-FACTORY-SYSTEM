import { Button } from "@/components/ui/button";
import { Download, Loader2, ShieldCheck } from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function ProvenanceAuditSection({
  isAuditingProvenance,
  handleRunProvenanceAudit,
  provenanceExport,
  handleDownloadProvenanceAudit,
}: {
  isAuditingProvenance: boolean;
  handleRunProvenanceAudit: () => Promise<void>;
  provenanceExport: "stock" | "ownership" | "adjustments" | null;
  handleDownloadProvenanceAudit: (section: "stock" | "ownership" | "adjustments") => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div
      className="flex w-full flex-col gap-2 rounded-xl border border-border/70 bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
      data-testid="mix-phase4-audit-controls"
    >
      <div>
        <p className="text-sm font-semibold">{t("factory-raw.rawStockSupplierProvenance")}</p>
        <p className="text-xs text-muted-foreground">{t("factory-raw.checksContainerOwnershipAdjust")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isAuditingProvenance}
          onClick={voidAsync(handleRunProvenanceAudit)}
          data-testid="button-audit-mix-raw-provenance"
        >
          {isAuditingProvenance ? (
            <Loader2 className="me-2 h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="me-2 h-4 w-4" />
          )}
          {isAuditingProvenance ? t("factory-raw.auditing") : t("factory-raw.auditRawStock")}
        </Button>
        {(["stock", "ownership", "adjustments"] as const).map((section) => (
          <Button
            key={section}
            type="button"
            variant="outline"
            size="sm"
            disabled={provenanceExport !== null}
            onClick={voidAsync(() => handleDownloadProvenanceAudit(section))}
            data-testid={`button-export-mix-${section}-audit`}
          >
            <Download className="me-1 h-4 w-4" />{" "}
            {section === "stock"
              ? t("factory-raw.stockCsv")
              : section === "ownership"
                ? t("factory-raw.ownerCsv")
                : t("factory-raw.adjustmentsCsv")}
          </Button>
        ))}
      </div>
    </div>
  );
}
