import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function HistoricalCsvButtons({
  auditExportLevel,
  handleDownloadHistoricalAudit,
}: {
  auditExportLevel: "batches" | "sources" | null;
  handleDownloadHistoricalAudit: (level: "batches" | "sources") => Promise<void>;
}) {
  return (
    <>
      <BatchCsvButton
        auditExportLevel={auditExportLevel}
        handleDownloadHistoricalAudit={handleDownloadHistoricalAudit}
      />
      <SourceCsvButton
        auditExportLevel={auditExportLevel}
        handleDownloadHistoricalAudit={handleDownloadHistoricalAudit}
      />
    </>
  );
}

function BatchCsvButton({
  auditExportLevel,
  handleDownloadHistoricalAudit,
}: {
  auditExportLevel: "batches" | "sources" | null;
  handleDownloadHistoricalAudit: (level: "batches" | "sources") => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={auditExportLevel !== null}
      onClick={voidAsync(() => handleDownloadHistoricalAudit("batches"))}
      className="gap-2"
      data-testid="button-download-mix-batch-audit"
    >
      <Download className="h-4 w-4" /> {t("factory-raw.batchCsv")}
    </Button>
  );
}

function SourceCsvButton({
  auditExportLevel,
  handleDownloadHistoricalAudit,
}: {
  auditExportLevel: "batches" | "sources" | null;
  handleDownloadHistoricalAudit: (level: "batches" | "sources") => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={auditExportLevel !== null}
      onClick={voidAsync(() => handleDownloadHistoricalAudit("sources"))}
      className="gap-2"
      data-testid="button-download-mix-source-audit"
    >
      <Download className="h-4 w-4" /> {t("factory-raw.sourceCsv")}
    </Button>
  );
}
