import { useRef, useState } from "react";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import type { InsuranceImportPreview } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, FactoryStaffMessage, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { saveErrorToast } from "@/lib/saveErrorToast";

interface InsuranceImportDialogProps {
  open: boolean;
  onClose: () => void;
}

export function InsuranceImportDialog({ open, onClose }: InsuranceImportDialogProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<InsuranceImportPreview | null>(null);
  const [workbookYear, setWorkbookYear] = useState(new Date().getFullYear());

  const reset = () => {
    setFile(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const close = () => {
    if (previewMutation.isPending || applyMutation.isPending) return;
    reset();
    onClose();
  };

  const previewMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(t("factory-staff.chooseAnXlsxWorkbook"));
      const formData = new FormData();
      formData.append("file", file);
      formData.append("year", String(workbookYear));
      const response = await fetch("/api/insurance/import/preview", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(body?.message || t("factory-staff.previewFailed2", { status: String(response.status) }));
      return body as InsuranceImportPreview;
    },
    onSuccess: setPreview,
    onError: saveErrorToast(toast, { title: t("factory-staff.workbookPreviewFailed") }),
  });

  const applyMutation = useMutation({
    mutationFn: createApplyRequest({ preview, t, recordChanges }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/insurance/members"] });
      toast({
        title: t("factory-staff.insuranceWorkbookImported"),
        description: t("factory-staff.memberSCreatedUpdated", {
          createdMembers: String(result.createdMembers),
          updatedMembers: String(result.updatedMembers),
          monthlyAmountsUpserted: String(result.monthlyAmountsUpserted),
        }),
      });
      reset();
      onClose();
    },
    onError: saveErrorToast(toast, { title: t("factory-staff.importFailed") }),
  });

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            {t("factory-staff.importInsuranceExcel")}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <WorkbookFormatHelp />

          <div className="grid gap-3 sm:grid-cols-[140px_1fr_auto] sm:items-end">
            <div className="space-y-1">
              <label htmlFor="insurance-import-year" className="text-sm font-medium">
                {t("factory-staff.workbookYear")}
              </label>
              <NumericInput
                id="insurance-import-year"
                min={2000}
                max={2100}
                value={workbookYear}
                onChange={(event) => {
                  setWorkbookYear(Number(event.target.value));
                  setPreview(null);
                }}
                data-testid="input-insurance-import-year"
              />
            </div>
            <Input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPreview(null);
              }}
              aria-label={t("factory-staff.workbook")}
              data-testid="input-insurance-import-file"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => previewMutation.mutate()}
              disabled={
                !file ||
                previewMutation.isPending ||
                !Number.isInteger(workbookYear) ||
                workbookYear < 2000 ||
                workbookYear > 2100
              }
              data-testid="button-preview-insurance-import"
            >
              {previewMutation.isPending ? (
                <Loader2 className="me-1 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="me-1 h-4 w-4" />
              )}
              {t("factory-staff.preview")}
            </Button>
          </div>

          {renderPreview(preview)}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={previewMutation.isPending || applyMutation.isPending}>
            {t("factory-staff.cancel")}
          </Button>
          {recordChanges.allowed && (
            <Button
              onClick={() => applyMutation.mutate()}
              disabled={!preview || preview.errors.length > 0 || preview.rows.length === 0 || applyMutation.isPending}
              data-testid="button-apply-insurance-import"
            >
              {applyMutation.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
              {tNode("factory-staff.importRows", { count: preview?.rows.length ?? 0 })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplateDownloadButton() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button asChild variant="outline" size="sm" data-testid="button-download-insurance-template">
      <a href="/api/insurance/import/template" download="Insurance_Import_Template.xlsx">
        <Download className="h-4 w-4" />
        {t("factory-staff.downloadTemplate")}
      </a>
    </Button>
  );
}

function renderPreview(preview: InsuranceImportPreview | null) {
  return (
    preview && (
      <div className="space-y-3" data-testid="insurance-import-preview">
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">
            <FactoryStaffMessage k="factory-staff.monthSheetS" params={{ count: preview.recognizedSheets.length }} />
          </Badge>
          <Badge variant="secondary">
            <FactoryStaffMessage k="factory-staff.validRowS" params={{ count: preview.rows.length }} />
          </Badge>
          {preview.errors.length > 0 && (
            <Badge variant="destructive">
              <FactoryStaffMessage k="factory-staff.errorS" params={{ count: preview.errors.length }} />
            </Badge>
          )}
          {preview.warnings.length > 0 && (
            <Badge variant="outline">
              <FactoryStaffMessage k="factory-staff.warningS" params={{ count: preview.warnings.length }} />
            </Badge>
          )}
        </div>

        {preview.recognizedSheets.length > 0 && (
          <div className="rounded-md border p-3">
            <p className="text-sm font-medium">
              <FactoryStaffMessage k="factory-staff.recognizedMonths" />
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {preview.recognizedSheets.map((sheet) => (
                <Badge key={sheet.sheetName} variant="outline">
                  {sheet.sheetName}: {sheet.rowCount}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {preview.errors.length > 0 && <AlertSection preview={preview} />}

        {preview.warnings.length > 0 && (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>
              <FactoryStaffMessage k="factory-staff.warnings" />
            </AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc space-y-1 ps-5">
                {preview.warnings.slice(0, 20).map((issue, index) => (
                  <li key={`${issue.sheetName}-${index}`}>
                    {issue.sheetName || <FactoryStaffMessage k="factory-staff.workbook" />}: {issue.message}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {preview.errors.length === 0 && preview.rows.length > 0 && (
          <Alert className="border-success-soft-border text-success-soft-foreground">
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>
              <FactoryStaffMessage k="factory-staff.readyToImport" />
            </AlertTitle>
            <AlertDescription>
              <FactoryStaffMessage k="factory-staff.theWorkbookIsValid" />
            </AlertDescription>
          </Alert>
        )}
      </div>
    )
  );
}

function WorkbookFormatHelp() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="rounded-md border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{t("factory-staff.workbookFormat")}</p>
        <TemplateDownloadButton />
      </div>
      <ul className="mt-1 list-disc space-y-1 ps-5 text-muted-foreground">
        <li>{t("factory-staff.nameSheetsJanuaryFebruary")}</li>
        <li>{t("factory-staff.sheetNamesSuchAs")}</li>
        <li>{t("factory-staff.eachSheetNeedsColumns")}</li>
        <li>{t("factory-staff.optionalColumnsStartDate")}</li>
        <li>{t("factory-staff.existingNamesAreUpdated")}</li>
      </ul>
    </div>
  );
}

function AlertSection({ preview }: { preview: NonNullable<InsuranceImportPreview | null> }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>
        <FactoryStaffMessage k="factory-staff.workbookErrors" />
      </AlertTitle>
      <AlertDescription>
        <ul className="mt-1 list-disc space-y-1 ps-5">
          {preview.errors.slice(0, 20).map((issue, index) => (
            <li key={`${issue.sheetName}-${issue.row}-${index}`}>
              {issue.sheetName || <FactoryStaffMessage k="factory-staff.workbook" />}
              {issue.row ? ` ${factoryStaffText("factory-staff.row", { row: String(issue.row) })}` : ""}:{" "}
              {issue.message}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function createApplyRequest({
  preview,
  t,
  recordChanges,
}: {
  preview: InsuranceImportPreview | null;
  t: typeof factoryStaffText;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
}) {
  return async () => {
    if (!preview || preview.errors.length > 0 || preview.rows.length === 0) {
      throw new Error(t("factory-staff.fixWorkbookErrorsBefore"));
    }
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    const response = await apiRequest("POST", "/api/insurance/import/apply", { rows: preview.rows });
    return response.json();
  };
}
