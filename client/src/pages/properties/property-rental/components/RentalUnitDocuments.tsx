import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { queryClient } from "@/lib/queryClient";
import { Download, Eye, FileText, RefreshCw, Trash2, Upload } from "lucide-react";

type RentalDocument = {
  id: number;
  displayName: string;
  originalName: string;
  fileType: string;
  sizeBytes: number;
  updatedAt: string;
};
type DocumentList = { documents: RentalDocument[]; canEdit: boolean; canDelete: boolean };

const accept =
  ".pdf,.jpg,.jpeg,.png,.gif,.webp,.tif,.tiff,.heic,.heif,.bmp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip";
const previewTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]);

async function checkedFetch(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: "include" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || `Document request failed (${response.status})`);
  }
  return response;
}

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
  const input = useRef<HTMLInputElement>(null);
  const pickerReplacement = useRef<RentalDocument | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [replacement, setReplacement] = useState<RentalDocument | null>(null);
  const [preview, setPreview] = useState<{ url: string; doc: RentalDocument } | null>(null);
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
    mutationFn: async (operation: { file: File; name: string; replacementId?: number } | { deleteId: number }) => {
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
      setFile(null);
      setName("");
      setReplacement(null);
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
      {preview && (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="break-all font-medium">{preview.doc.displayName}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={preview.url} target="_blank" rel="noopener noreferrer">
                  Open in new tab
                </a>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPreview(null)}>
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
      )}
      {data.canEdit && (
        <div className="space-y-2 rounded-lg border p-3">
          <input
            ref={input}
            type="file"
            accept={accept}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (!selected) return;
              const target = pickerReplacement.current;
              setReplacement(target);
              setFile(selected);
              setName(target?.displayName ?? selected.name.replace(/\.[^.]+$/, "").slice(0, 200));
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                setReplacement(null);
                setFile(null);
                setName("");
                pickerReplacement.current = null;
                input.current?.click();
              }}
            >
              <Upload className="mr-2 h-4 w-4" /> Upload file
            </Button>
            <span className="text-xs text-muted-foreground">25 MB per document · 10 MB per image</span>
          </div>
          {replacement && !file && <p className="text-sm">Choose a replacement for {replacement.displayName}.</p>}
          {file && (
            <div className="space-y-2">
              <p className="break-all text-sm">{replacement ? "Replacing: " + replacement.displayName : file.name}</p>
              <Input
                aria-label="Document name"
                value={name}
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={mutation.isPending}
                  onClick={() =>
                    mutation.mutate({
                      file,
                      name: name.trim() || file.name.slice(0, 200),
                      replacementId: replacement?.id,
                    })
                  }
                >
                  {mutation.isPending ? "Saving…" : replacement ? "Replace file" : "Save document"}
                </Button>
                <Button
                  variant="outline"
                  disabled={mutation.isPending}
                  onClick={() => {
                    setReplacement(null);
                    setFile(null);
                    setName("");
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {data.documents.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          No documents uploaded yet.
        </p>
      ) : (
        <div className="space-y-2">
          {data.documents.map((doc) => (
            <div
              key={doc.id}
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
                  <Button variant="outline" size="sm" disabled={viewing} onClick={() => void view(doc)}>
                    <Eye className="mr-1 h-4 w-4" /> View
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => void download(doc)}>
                  <Download className="mr-1 h-4 w-4" /> Download
                </Button>
                {data.canEdit && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mutation.isPending}
                    onClick={() => {
                      pickerReplacement.current = doc;
                      setReplacement(doc);
                      setName(doc.displayName);
                      setFile(null);
                      input.current?.click();
                    }}
                  >
                    <RefreshCw className="mr-1 h-4 w-4" /> Replace
                  </Button>
                )}
                {data.canDelete && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={mutation.isPending}
                    onClick={async () => {
                      const confirmed = await confirmAction({
                        title: `Delete "${doc.displayName}"?`,
                        description: "This cannot be undone.",
                        confirmText: "Delete",
                        tone: "destructive",
                      });
                      if (confirmed) mutation.mutate({ deleteId: doc.id });
                    }}
                  >
                    <Trash2 className="mr-1 h-4 w-4" /> Delete
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
