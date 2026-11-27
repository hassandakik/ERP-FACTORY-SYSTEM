import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { queryClient } from "@/lib/queryClient";
import { RentalDocumentPreview } from "./RentalDocumentPreview";
import { RentalDocumentRow } from "./RentalDocumentRow";
import { RentalDocumentUploadPanel, useRentalDocumentDraft, type DocumentUpload } from "./RentalDocumentUploadPanel";
import {
  checkedFetch,
  previewTypes,
  type DocumentList,
  type DocumentPreview,
  type RentalDocument,
} from "./rentalDocumentShared";

export function RentalUnitDocuments({
  apiBase,
  unitId,
  companyId,
}: {
  apiBase: string;
  unitId: number;
  companyId: number | undefined;
}) {
  const endpoint = `${apiBase}/units/${unitId}/documents`;
  const key = [endpoint, companyId];
  const { toast } = useToast();
  const draft = useRentalDocumentDraft();
  const [preview, setPreview] = useState<DocumentPreview | null>(null);
  const [viewing, setViewing] = useState(false);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview]
  );
  const { data, isLoading, isError, refetch } = useQuery<DocumentList>({
    queryKey: key,
    enabled: companyId !== undefined,
    queryFn: async () => (await checkedFetch(endpoint)).json(),
    staleTime: 0,
  });
  const mutation = useMutation({
    mutationFn: async (operation: DocumentUpload | { deleteId: number }) => {
      if ("deleteId" in operation) {
        await checkedFetch(`${endpoint}/${operation.deleteId}`, { method: "DELETE" });
      } else {
        const body = new FormData();
        body.append("file", operation.file);
        body.append("displayName", operation.name);
        const url = operation.replacementId ? `${endpoint}/${operation.replacementId}` : endpoint;
        await checkedFetch(url, { method: operation.replacementId ? "PUT" : "POST", body });
      }
    },
    onSuccess: async (_, operation) => {
      draft.reset();
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: key, exact: true });
      toast({
        title:
          "deleteId" in operation
            ? "Document deleted"
            : operation.replacementId
              ? "Document replaced"
              : "Document uploaded",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Document operation failed", description: error.message, variant: "destructive" }),
  });
  async function view(doc: RentalDocument) {
    setViewing(true);
    try {
      const response = await checkedFetch(`${endpoint}/${doc.id}/file`);
      const blob = await response.blob();
      if (blob.type !== doc.fileType || blob.size !== doc.sizeBytes || !previewTypes.has(blob.type)) {
        throw new Error("File content changed. Refresh the document list and try again.");
      }
      setPreview({ url: URL.createObjectURL(blob), doc });
    } catch (error) {
      toast({
        title: "Could not open file",
        description: error instanceof Error ? error.message : "Preview failed",
        variant: "destructive",
      });
    } finally {
      setViewing(false);
    }
  }
  async function download(doc: RentalDocument) {
    try {
      await downloadFromUrl(`${endpoint}/${doc.id}/file?download=1`, {
        fileName: doc.originalName,
        preferLocalFileName: true,
      });
    } catch (error) {
      toast({
        title: "Download failed",
        description: error instanceof Error ? error.message : "Could not download file",
        variant: "destructive",
      });
    }
  }

  if (isLoading)
    return (
      <p role="status" className="py-4 text-sm text-muted-foreground">
        Loading documents…
      </p>
    );
  if (isError || !data)
    return (
      <div className="space-y-2 py-4">
        <p role="alert" className="text-sm text-muted-foreground">
          Could not load documents.
        </p>
        <Button variant="outline" onClick={() => void refetch()}>
          Retry
        </Button>
      </div>
    );

  return (
    <section className="space-y-4 py-3" aria-label="Rental unit documents">
      <div>
        <h3 className="font-semibold">Documents</h3>
        <p className="text-sm text-muted-foreground">Rental agreements, photos, and other files for this unit.</p>
      </div>
      {preview && <RentalDocumentPreview preview={preview} onClose={() => setPreview(null)} />}
      {data.canEdit && (
        <RentalDocumentUploadPanel
          draft={draft}
          busy={mutation.isPending}
          onSave={(upload) => mutation.mutate(upload)}
        />
      )}
      {data.documents.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          No documents uploaded yet.
        </p>
      ) : (
        <div className="space-y-2">
          {data.documents.map((doc) => (
            <RentalDocumentRow
              key={doc.id}
              doc={doc}
              canEdit={data.canEdit}
              canDelete={data.canDelete}
              viewing={viewing}
              busy={mutation.isPending}
              onView={(target) => void view(target)}
              onDownload={(target) => void download(target)}
              onReplace={draft.open}
              onDelete={(target) => mutation.mutate({ deleteId: target.id })}
            />
          ))}
        </div>
      )}
    </section>
  );
}
