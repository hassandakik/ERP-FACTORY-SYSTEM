import type { RefObject } from "react";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Eye, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

export type RentalDocument = {
  id: number;
  displayName: string;
  originalName: string;
  fileType: string;
  sizeBytes: number;
  updatedAt: string;
};

const accept =
  ".pdf,.jpg,.jpeg,.png,.gif,.webp,.tif,.tiff,.heic,.heif,.bmp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip";
export const previewTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]);

export function DocumentPreview({ url, doc, onClose }: { url: string; doc: RentalDocument; onClose: () => void }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all font-medium">{doc.displayName}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={url} target="_blank" rel="noopener noreferrer">
              {t("property-rental.openInNewTab")}
            </a>
          </Button>
          <Button variant="outline" size="sm" onClick={onClose}>
            {t("property-rental.closePreview")}
          </Button>
        </div>
      </div>
      {doc.fileType === "application/pdf" ? (
        <iframe src={url} title={doc.displayName} className="h-[55vh] w-full rounded border" />
      ) : (
        <img src={url} alt={doc.displayName} className="mx-auto max-h-[55vh] max-w-full object-contain" />
      )}
    </div>
  );
}

interface UploadPanelProps {
  inputRef: RefObject<HTMLInputElement | null>;
  file: File | null;
  name: string;
  replacement: RentalDocument | null;
  busy: boolean;
  onPicked: (file: File) => void;
  onChooseNew: () => void;
  onNameChange: (name: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

export function DocumentUploadPanel(props: UploadPanelProps) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const { inputRef, file, name, replacement, busy } = props;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <input
        ref={inputRef}
        type="file"
        aria-label={t("property-rental.uploadFile")}
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          if (selected) props.onPicked(selected);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={busy} onClick={props.onChooseNew}>
          <Upload className="me-2 h-4 w-4" /> {t("property-rental.uploadFile")}
        </Button>
        <span className="text-xs text-muted-foreground">{t("property-rental.t25MbPerDocument")}</span>
      </div>
      {replacement && !file && (
        <p className="text-sm">
          {tNode("property-rental.chooseAReplacementFor", { displayName: replacement.displayName })}
        </p>
      )}
      {file && (
        <div className="space-y-2">
          <p className="break-all text-sm">
            {replacement
              ? propertyRentalText("property-rental.replacing", { name: replacement.displayName })
              : file.name}
          </p>
          <Input
            aria-label={t("property-rental.documentName")}
            value={name}
            maxLength={200}
            onChange={(event) => props.onNameChange(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={props.onSave}>
              {busy
                ? t("property-rental.saving")
                : replacement
                  ? t("property-rental.replaceFile")
                  : t("property-rental.saveDocument")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={props.onCancel}>
              {t("property-rental.cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DocumentRowProps {
  doc: RentalDocument;
  canEdit: boolean;
  canDelete: boolean;
  viewing: boolean;
  busy: boolean;
  onView: (doc: RentalDocument) => void;
  onDownload: (doc: RentalDocument) => void;
  onReplace: (doc: RentalDocument) => void;
  onDelete: (doc: RentalDocument) => void;
}

async function confirmDelete(doc: RentalDocument, onDelete: (doc: RentalDocument) => void) {
  const confirmed = await confirmAction({
    title: propertyRentalText("property-rental.deleteThisCannotBe", { displayName: String(doc.displayName) }),
    confirmText: propertyRentalText("property-rental.delete2"),
    tone: "destructive",
  });
  if (confirmed) onDelete(doc);
}

export function DocumentRow({ doc, canEdit, canDelete, viewing, busy, ...actions }: DocumentRowProps) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
      data-testid={`rental-document-${doc.id}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="break-words font-medium">{doc.displayName}</p>
          <p className="break-all text-xs text-muted-foreground">
            {doc.originalName} · {(doc.sizeBytes / 1024).toFixed(0)} KB
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {previewTypes.has(doc.fileType) && (
          <Button variant="outline" size="sm" disabled={viewing} onClick={() => actions.onView(doc)}>
            <Eye className="me-1 h-4 w-4" /> {t("property-rental.view")}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => actions.onDownload(doc)}>
          <Download className="me-1 h-4 w-4" /> {t("property-rental.download")}
        </Button>
        {canEdit && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => actions.onReplace(doc)}>
            <RefreshCw className="me-1 h-4 w-4" /> {t("property-rental.replace")}
          </Button>
        )}
        {canDelete && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void confirmDelete(doc, actions.onDelete)}>
            <Trash2 className="me-1 h-4 w-4" /> {t("property-rental.delete2")}
          </Button>
        )}
      </div>
    </div>
  );
}
