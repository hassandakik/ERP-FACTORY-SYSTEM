import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast as showToast, useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
import { queryClient } from "@/lib/queryClient";
import {
  DocumentPreview,
  DocumentRow,
  DocumentUploadPanel,
  previewTypes,
  type RentalDocument,
} from "./RentalUnitDocumentParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";
import { saveErrorToast } from "@/lib/saveErrorToast";

type DocumentList = { documents: RentalDocument[]; canEdit: boolean; canDelete: boolean };

async function checkedFetch(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: "include" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      error?.message || propertyRentalText("property-rental.documentRequestFailed", { status: String(response.status) })
    );
  }
  return response;
}

async function downloadDocument(endpoint: string, doc: RentalDocument) {
  try {
    await downloadFromUrl(`${endpoint}/${doc.id}/file?download=1`, {
      fileName: doc.originalName,
      preferLocalFileName: true,
    });
  } catch (error) {
    showToast({
      title: propertyRentalText("property-rental.downloadFailed"),
      description: error instanceof Error ? error.message : propertyRentalText("property-rental.couldNotDownloadFile"),
      variant: "destructive",
    });
  }
}

/** Says the documents could not be read and offers a retry. */
function DocumentsLoadError({ refetch }: { refetch: () => Promise<unknown> }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="space-y-2 py-4">
      <p role="alert" className="text-sm text-muted-foreground">
        {t("property-rental.couldNotLoadDocuments")}
      </p>
      <Button variant="outline" onClick={() => void refetch()}>
        {t("property-rental.retry")}
      </Button>
    </div>
  );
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
  const { t } = useModuleTranslation(propertyRentalCatalog);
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
      clearSelection();
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: key, exact: true });
      toast({
        title:
          "deleteId" in operation
            ? t("property-rental.documentDeleted")
            : operation.replacementId
              ? t("property-rental.documentReplaced")
              : t("property-rental.documentUploaded"),
      });
    },
    onError: saveErrorToast(toast, { title: t("property-rental.documentOperationFailed") }),
  });
  function clearSelection() {
    setReplacement(null);
    setFile(null);
    setName("");
  }
  /** Open the file picker for a new document (null) or to replace an existing one. */
  function choose(target: RentalDocument | null) {
    pickerReplacement.current = target;
    setReplacement(target);
    setName(target?.displayName ?? "");
    setFile(null);
    input.current?.click();
  }
  function picked(selected: File) {
    const target = pickerReplacement.current;
    setReplacement(target);
    setFile(selected);
    setName(target?.displayName ?? selected.name.replace(/\.[^.]+$/, "").slice(0, 200));
  }
  async function view(doc: RentalDocument) {
    setViewing(true);
    try {
      const response = await checkedFetch(`${endpoint}/${doc.id}/file`);
      const blob = await response.blob();
      if (blob.type !== doc.fileType || blob.size !== doc.sizeBytes || !previewTypes.has(blob.type)) {
        throw new Error(propertyRentalText("property-rental.fileContentChangedRefresh"));
      }
      setPreview({ url: URL.createObjectURL(blob), doc });
    } catch (error) {
      toast({
        title: t("property-rental.couldNotOpenFile"),
        description: error instanceof Error ? error.message : t("property-rental.previewFailed"),
        variant: "destructive",
      });
    } finally {
      setViewing(false);
    }
  }
  if (isLoading)
    return (
      <p role="status" className="py-4 text-sm text-muted-foreground">
        {t("property-rental.loadingDocuments")}
      </p>
    );
  if (isError || !data) return <DocumentsLoadError refetch={refetch} />;

  return (
    <section className="space-y-4 py-3" aria-label={t("property-rental.rentalUnitDocuments")}>
      <div>
        <h3 className="font-semibold">{t("property-rental.documents")}</h3>
        <p className="text-sm text-muted-foreground">{t("property-rental.rentalAgreementsPhotosAnd")}</p>
      </div>
      {preview && <DocumentPreview url={preview.url} doc={preview.doc} onClose={() => setPreview(null)} />}
      {data.canEdit && (
        <DocumentUploadPanel
          inputRef={input}
          file={file}
          name={name}
          replacement={replacement}
          busy={mutation.isPending}
          onPicked={picked}
          onChooseNew={() => choose(null)}
          onNameChange={setName}
          onSave={() =>
            file &&
            mutation.mutate({ file, name: name.trim() || file.name.slice(0, 200), replacementId: replacement?.id })
          }
          onCancel={clearSelection}
        />
      )}
      {data.documents.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t("property-rental.noDocumentsUploadedYet")}
        </p>
      ) : (
        <div className="space-y-2">
          {data.documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              canEdit={data.canEdit}
              canDelete={data.canDelete}
              viewing={viewing}
              busy={mutation.isPending}
              onView={(target) => void view(target)}
              onDownload={(target) => void downloadDocument(endpoint, target)}
              onReplace={choose}
              onDelete={(target) => mutation.mutate({ deleteId: target.id })}
            />
          ))}
        </div>
      )}
    </section>
  );
}
