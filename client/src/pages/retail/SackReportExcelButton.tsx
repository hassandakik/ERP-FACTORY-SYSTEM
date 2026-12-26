import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { useSackReviewGuard } from "./useSackReviewGuard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export function SackReportExcelButton({
  companyId,
  path,
  subject,
  allowed,
  disabled,
}: {
  companyId: number;
  path: string;
  subject: string;
  allowed: boolean;
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ path: string; message: string } | null>(null);
  const current = useSackReviewGuard(companyId, allowed, path);
  async function download() {
    if (busy || disabled || !current()) return;
    setBusy(true);
    setError(null);
    try {
      await downloadFromUrl(path, {
        fileName: exportFileName(subject, "xlsx"),
        assertCurrent() {
          if (!current()) throw new DOMException("The report changed before the file was ready.", "AbortError");
        },
      });
    } catch (failure) {
      if (current())
        setError({
          path,
          message: failure instanceof Error ? failure.message : t("retail.excelExportFailed"),
        });
    } finally {
      setBusy(false);
    }
  }
  if (!allowed) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button disabled={disabled || busy} onClick={() => void download()}>
        <Download className="h-4 w-4" />
        {busy ? t("retail.preparingExcel") : t("retail.exportExcel")}
      </Button>
      {error?.path === path && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error.message}
        </ErrorText>
      )}
    </div>
  );
}
