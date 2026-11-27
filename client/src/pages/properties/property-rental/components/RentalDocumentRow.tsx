import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Download, Eye, FileText, RefreshCw, Trash2 } from "lucide-react";
import { previewTypes, type RentalDocument } from "./rentalDocumentShared";

type RentalDocumentRowProps = {
  doc: RentalDocument;
  canEdit: boolean;
  canDelete: boolean;
  viewing: boolean;
  busy: boolean;
  onView: (doc: RentalDocument) => void;
  onDownload: (doc: RentalDocument) => void;
  onReplace: (doc: RentalDocument) => void;
  onDelete: (doc: RentalDocument) => void;
};

async function confirmDelete(doc: RentalDocument, onDelete: (doc: RentalDocument) => void) {
  const confirmed = await confirmAction({
    title: "Delete this document?",
    description: "This cannot be undone.",
    confirmText: "Delete",
    tone: "destructive",
    details: [{ label: "Document", value: doc.displayName }],
  });
  if (confirmed) onDelete(doc);
}

export function RentalDocumentRow({
  doc,
  canEdit,
  canDelete,
  viewing,
  busy,
  onView,
  onDownload,
  onReplace,
  onDelete,
}: RentalDocumentRowProps) {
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
          <Button variant="outline" size="sm" disabled={viewing} onClick={() => onView(doc)}>
            <Eye className="mr-1 h-4 w-4" /> View
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => onDownload(doc)}>
          <Download className="mr-1 h-4 w-4" /> Download
        </Button>
        {canEdit && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onReplace(doc)}>
            <RefreshCw className="mr-1 h-4 w-4" /> Replace
          </Button>
        )}
        {canDelete && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void confirmDelete(doc, onDelete)}>
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        )}
      </div>
    </div>
  );
}
