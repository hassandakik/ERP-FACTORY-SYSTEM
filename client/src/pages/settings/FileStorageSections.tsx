import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, X, Loader2, FileText, FileImage, FileSpreadsheet, File } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

interface StoredFile {
  id: number;
  folderId: number | null;
  fileName: string;
  displayName: string | null;
  fileType: string;
  fileSize: number;
  description: string | null;
  uploadedBy: string | null;
  uploadedAt: string;
}

type PreviewType = "pdf" | "image" | "csv" | "text" | "excel" | "unsupported";
interface PreviewState {
  file: StoredFile;
  type: PreviewType;
  blobUrl?: string;
  text?: string;
  rows?: unknown[][];
  loading: boolean;
  error?: boolean;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function visibleName(file: StoredFile) {
  return file.displayName || file.fileName;
}

function getPreviewType(file: StoredFile): PreviewType {
  const mt = file.fileType.toLowerCase();
  const name = file.fileName.toLowerCase();
  if (mt === "application/pdf") return "pdf";
  if (mt.startsWith("image/")) return "image";
  if (mt.includes("spreadsheet") || mt.includes("excel") || name.endsWith(".xlsx") || name.endsWith(".xls"))
    return "excel";
  if (name.endsWith(".csv")) return "csv";
  if (mt.startsWith("text/") || name.endsWith(".txt")) return "text";
  return "unsupported";
}

function FileIcon({ fileType, fileName, className }: { fileType: string; fileName: string; className?: string }) {
  const mt = fileType.toLowerCase();
  const name = fileName.toLowerCase();
  if (mt === "application/pdf") return <FileText className={`text-destructive-soft-foreground ${className}`} />;
  if (mt.startsWith("image/")) return <FileImage className={`text-brand-soft-foreground ${className}`} />;
  if (
    mt.includes("spreadsheet") ||
    mt.includes("excel") ||
    name.endsWith(".xlsx") ||
    name.endsWith(".xls") ||
    name.endsWith(".csv")
  )
    return <FileSpreadsheet className={`text-success-soft-foreground ${className}`} />;
  if (mt.includes("word") || name.endsWith(".doc") || name.endsWith(".docx"))
    return <FileText className={`text-brand-soft-foreground ${className}`} />;
  return <File className={`text-muted-foreground ${className}`} />;
}

/** First rows of a spreadsheet file. */
function CsvPreviewTable({ rows }: { rows: unknown[][] }) {
  return (
    <div className="overflow-auto max-h-[65vh] max-sm:max-h-none max-sm:overflow-visible">
      <MobileCardsTable className="text-xs w-full border-collapse" data-testid="preview-table">
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              className={ri === 0 ? "bg-muted font-semibold" : "border-b border-border/40 hover:bg-muted/30"}
            >
              {row.map((cell, ci: number) => (
                <td key={ci} className="px-2 py-1 border-e border-border/40 whitespace-nowrap max-w-[200px] truncate">
                  {cell == null ? "" : String(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

export function PreviewModal({
  preview,
  onClose,
  onDownload,
}: {
  preview: PreviewState | null;
  onClose: () => void;
  onDownload: (file: StoredFile) => void;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  if (!preview) return null;
  const { file, type, blobUrl, text, rows, loading, error } = preview;

  const resolveLoadingCsvExcelRows = () =>
    !loading &&
    !error &&
    (type === "csv" || type === "excel") &&
    (!rows || rows.length === 0) && (
      <p className="text-muted-foreground text-sm">{t("settings-exports.noDataToPreview")}</p>
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-4xl w-full max-h-[90vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-5 pb-3 border-b flex-row items-center justify-between">
          <DialogTitle className="truncate max-w-[80%] text-base">{visibleName(file)}</DialogTitle>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onDownload(file)} data-testid="button-preview-download">
              <Download className="h-4 w-4 me-1" />
              {t("settings-exports.download")}
            </Button>
            <Button
              aria-label={t("settings-exports.close")}
              size="icon"
              variant="ghost"
              onClick={onClose}
              data-testid="button-preview-close"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-auto p-4 min-h-[300px]">
          {loading && (
            <div className="flex items-center justify-center h-40 gap-2 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{t("settings-exports.loadingPreview")}</span>
            </div>
          )}
          {error && (
            <div className="flex flex-col items-center justify-center h-40 text-muted-foreground gap-2">
              <FileText className="h-10 w-10 opacity-30" />
              <p>{t("settings-exports.couldNotLoadPreview")}</p>
            </div>
          )}
          {renderPdfPreview(loading, error, type, blobUrl)}
          {renderImagePreview(loading, error, type, blobUrl, file)}
          {!loading && !error && (type === "csv" || type === "excel") && rows && rows.length > 0 && (
            <CsvPreviewTable rows={rows} />
          )}
          {resolveLoadingCsvExcelRows()}
          {renderTextPreview(loading, error, type, text)}
          {!loading && !error && type === "unsupported" && (
            <div className="flex flex-col items-center justify-center h-40 gap-3 text-muted-foreground">
              <FileIcon fileType={file.fileType} fileName={file.fileName} className="h-12 w-12" />
              <p className="font-medium">{visibleName(file)}</p>
              <p className="text-sm">
                {file.fileType} &bull; {formatSize(file.fileSize)}
              </p>
              <p className="text-sm">{t("settings-exports.previewNotAvailableFor")}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export { FileIcon, formatSize, visibleName, getPreviewType };

function renderTextPreview(loading: boolean, error: boolean | undefined, type: PreviewType, text: string | undefined) {
  return (
    !loading &&
    !error &&
    type === "text" &&
    text !== undefined && (
      <pre
        className="text-xs whitespace-pre-wrap font-mono bg-muted/30 p-4 rounded-sm max-h-[65vh] overflow-auto max-sm:max-h-none max-sm:overflow-visible"
        data-testid="preview-text"
      >
        {text}
      </pre>
    )
  );
}

function renderPdfPreview(
  loading: boolean,
  error: boolean | undefined,
  type: PreviewType,
  blobUrl: string | undefined
) {
  return (
    !loading &&
    !error &&
    type === "pdf" &&
    blobUrl && (
      <iframe
        src={blobUrl}
        title={settingsExportsText("settings-exports.pdfPreview")}
        className="w-full h-[65vh] rounded-sm border-0"
        data-testid="preview-pdf"
      />
    )
  );
}

function renderImagePreview(
  loading: boolean,
  error: boolean | undefined,
  type: PreviewType,
  blobUrl: string | undefined,
  file: StoredFile
) {
  return (
    !loading &&
    !error &&
    type === "image" &&
    blobUrl && (
      <div className="flex items-center justify-center">
        <img
          src={blobUrl}
          alt={visibleName(file)}
          className="max-w-full max-h-[65vh] rounded-sm object-contain"
          data-testid="preview-image"
        />
      </div>
    )
  );
}
