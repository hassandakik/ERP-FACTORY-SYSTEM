import { Button } from "@/components/ui/button";
import type { DocumentPreview } from "./rentalDocumentShared";

export function RentalDocumentPreview({ preview, onClose }: { preview: DocumentPreview; onClose: () => void }) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all font-medium">{preview.doc.displayName}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={preview.url} target="_blank" rel="noopener noreferrer">
              Open in new tab
            </a>
          </Button>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close preview
          </Button>
        </div>
      </div>
      {preview.doc.fileType === "application/pdf" ? (
        <iframe src={preview.url} title={preview.doc.displayName} className="h-[55vh] w-full rounded border" />
      ) : (
        <img
          src={preview.url}
          alt={preview.doc.displayName}
          className="mx-auto max-h-[55vh] max-w-full object-contain"
        />
      )}
    </div>
  );
}
