/**
 * DocumentsModal — extracted sub-component.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { isApiError } from "@/lib/api/request";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { downloadFromUrl } from "@/lib/exportFile";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ShippingDocument } from "../types";
import { LIST_KEY } from "../utils";
import { DocumentsModalDialog } from "./DocumentsModalDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function DocumentsModal({
  open,
  rowId,
  invoiceNumber,
  onClose,
}: {
  open: boolean;
  rowId: number | null;
  invoiceNumber: string;
  onClose: () => void;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newDocName, setNewDocName] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  useEffect(() => {
    setPendingFile(null);
    setNewDocName("");
  }, [rowId]);

  // IMPORTANT: queryKey[0] must be the full fetch URL — the default fetcher uses only queryKey[0].
  // Using [LIST_KEY, rowId, "documents"] would cause every refetch to hit LIST_KEY (the row list)
  // instead of the documents endpoint, wiping the docs list after each optimistic update.
  const docsKey = rowId !== null ? [`${LIST_KEY}/${rowId}/documents`] : [`${LIST_KEY}/null/documents`];
  const {
    data: docs = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<ShippingDocument[]>({
    queryKey: docsKey,
    enabled: open && rowId !== null,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ file, displayName }: { file: File; displayName: string }) => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("displayName", displayName);
      const resp = await fetch(`${LIST_KEY}/${rowId}/documents`, {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ message: t("factory-loading.uploadFailed") }));
        throw new Error(err.message || t("factory-loading.uploadFailed"));
      }
      return resp.json() as Promise<ShippingDocument>;
    },
    onSuccess: (doc: ShippingDocument) => {
      queryClient.setQueryData<ShippingDocument[]>(docsKey, (old = []) => [...old, doc]);
      // Invalidate the main row list to refresh document counts, but NOT docsKey
      // (docsKey already has the correct optimistic data from setQueryData above)
      void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
      setPendingFile(null);
      setNewDocName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast({ title: t("factory-loading.documentUploaded"), description: doc.displayName });
    },
    onError: saveErrorToast(toast, { title: t("factory-loading.uploadFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: createDeleteRequest({ rowId }),
    onSuccess: createDeleteOnSuccess({ docsKey, toast, t }),
    onError: saveErrorToast(toast, { title: t("factory-loading.deleteFailed") }),
  });

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingFile(file);
    setNewDocName(file.name.replace(/\.[^.]+$/, ""));
    e.target.value = "";
  }

  function handleUpload() {
    if (!pendingFile) return;
    uploadMutation.mutate({ file: pendingFile, displayName: newDocName || pendingFile.name });
  }

  async function handleViewDoc(doc: ShippingDocument) {
    try {
      const resp = await fetch(doc.fileUrl, { credentials: "include" });
      if (!resp.ok) {
        const isJson = resp.headers.get("content-type")?.includes("application/json");
        const msg = isJson ? (await resp.json()).message : await resp.text();
        const isLegacyFile = resp.status === 404;
        toast({
          title: isLegacyFile ? t("factory-loading.fileNoLongerAvailable") : t("factory-loading.fileUnavailable"),
          description: isLegacyFile
            ? t("factory-loading.thisFileWasUploaded")
            : msg || t("factory-loading.serverReturned", { status: String(resp.status) }),
          variant: "destructive",
        });
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast({
        title: t("factory-loading.couldNotOpenFile"),
        description: t("factory-loading.networkError"),
        variant: "destructive",
      });
    }
  }

  async function handleDownloadDoc(doc: ShippingDocument) {
    try {
      await downloadFromUrl(doc.fileUrl, {
        fileName: doc.originalName || doc.fileName || doc.displayName || "document",
        preferLocalFileName: true,
      });
    } catch (error) {
      toast({
        title: t("factory-loading.couldNotDownloadFile"),
        description: error instanceof Error ? error.message : t("factory-loading.downloadFailed"),
        variant: "destructive",
      });
    }
  }

  function fmtSize(bytes: number | null) {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <DocumentsModalDialog
      open={open}
      onClose={onClose}
      invoiceNumber={invoiceNumber}
      isLoading={isLoading}
      isError={isError}
      docs={docs}
      refetch={refetch}
      recordChanges={recordChanges}
      deleteMutation={deleteMutation}
      fmtSize={fmtSize}
      handleViewDoc={handleViewDoc}
      handleDownloadDoc={handleDownloadDoc}
      fileInputRef={fileInputRef}
      handleFileSelect={handleFileSelect}
      pendingFile={pendingFile}
      newDocName={newDocName}
      setNewDocName={setNewDocName}
      handleUpload={handleUpload}
      uploadMutation={uploadMutation}
      setPendingFile={setPendingFile}
    />
  );
}

// ─── WhatsApp Package Modal ────────────────────────────────────────────────────

function createDeleteRequest({ rowId }: { rowId: number | null }) {
  return async (docId: number) => {
    await apiRequest("DELETE", `${LIST_KEY}/${rowId}/documents/${docId}`, undefined).catch((error: unknown) => {
      // Already deleted elsewhere: the result the user asked for.
      if (!isApiError(error) || error.status !== 404) throw error;
    });
    return { deletedId: docId };
  };
}

function createDeleteOnSuccess({
  docsKey,
  toast,
  t,
}: {
  docsKey: string[];
  toast: ReturnType<typeof useToast>["toast"];
  t: typeof factoryLoadingText;
}) {
  return ({ deletedId }: { deletedId: number }) => {
    queryClient.setQueryData<ShippingDocument[]>(docsKey, (old = []) => old.filter((d) => d.id !== deletedId));
    // Invalidate the main row list to refresh document counts, but NOT docsKey
    void queryClient.invalidateQueries({ queryKey: [LIST_KEY] });
    toast({ title: t("factory-loading.documentRemoved") });
  };
}
