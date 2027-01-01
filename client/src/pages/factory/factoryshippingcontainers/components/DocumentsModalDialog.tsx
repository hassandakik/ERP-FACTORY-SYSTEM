// Extracted from ./DocumentsModal.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Separator } from "@/components/ui/separator";
import { XCircle, Upload, Check, X, Paperclip } from "lucide-react";
import type { ShippingDocument } from "../types";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { DataTable } from "@/components/ui/data-table";
import { shippingDocumentColumns } from "./shippingDocumentColumns";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

const FILE_INPUT = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.chooseFile");
  },
  "data-testid": "input-file-upload",
} as const;

export function DocumentsModalDialog({
  open,
  onClose,
  invoiceNumber,
  isLoading,
  isError,
  docs,
  refetch,
  recordChanges,
  deleteMutation,
  fmtSize,
  handleViewDoc,
  handleDownloadDoc,
  fileInputRef,
  handleFileSelect,
  pendingFile,
  newDocName,
  setNewDocName,
  handleUpload,
  uploadMutation,
  setPendingFile,
}: {
  open: boolean;
  onClose: () => void;
  invoiceNumber: string;
  isLoading: boolean;
  isError: boolean;
  docs: ShippingDocument[];
  refetch: (options?: RefetchOptions) => Promise<QueryObserverResult<ShippingDocument[], Error>>;
  recordChanges: ExistingRecordChangeAccess;
  deleteMutation: UseMutationResult<{ deletedId: number }, ClientErrorLike, number, unknown>;
  fmtSize: (bytes: number | null) => string;
  handleViewDoc: (doc: ShippingDocument) => Promise<void>;
  handleDownloadDoc: (doc: ShippingDocument) => Promise<void>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  handleFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  pendingFile: File | null;
  newDocName: string;
  setNewDocName: Dispatch<SetStateAction<string>>;
  handleUpload: () => void;
  uploadMutation: UseMutationResult<ShippingDocument, ClientErrorLike, { file: File; displayName: string }, unknown>;
  setPendingFile: Dispatch<SetStateAction<File | null>>;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const form = useLinkedDialogForm({ displayName: newDocName });
  return (
    <FormDialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      form={form}
      title={
        <span className="flex items-center gap-2">
          <Paperclip className="h-4 w-4" />
          {tNode("factory-loading.documents", {
            invoiceNumber: <span className="font-mono text-sm text-muted-foreground font-normal">{invoiceNumber}</span>,
          })}
        </span>
      }
      onSubmit={() => undefined}
      submit={{ hidden: true }}
      cancel={{ label: t("factory-loading.close") }}
      contentClassName="max-w-2xl"
    >
      {isLoading ? (
        <LoadingState title={t("factory-loading.loadingDocuments")} className="py-8" />
      ) : isError && docs.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-loading.tryAgain")} className="py-8" />
      ) : docs.length === 0 ? (
        <NoDocumentsUploadedYetSection />
      ) : (
        <DataTable
          columns={shippingDocumentColumns({
            t,
            recordChanges,
            deleteMutation,
            fmtSize,
            handleViewDoc,
            handleDownloadDoc,
          })}
          rows={docs}
          rowKey={(doc) => doc.id}
          rowProps={(doc) => ({
            "data-testid": `row-doc-${doc.id}`,
            className: doc.isGhost ? "bg-destructive/5" : undefined,
          })}
        />
      )}

      {recordChanges.allowed && <Separator />}

      {recordChanges.allowed && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            {t("factory-loading.uploadDocument")}
          </p>
          <p className="text-xs text-muted-foreground">{t("factory-loading.max25MbPer")}</p>
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileSelect} {...FILE_INPUT} />
          {pendingFile ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground border rounded-md px-2 py-1.5">
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{pendingFile.name}</span>
              </div>
              <FormTextField
                control={form.control}
                name="displayName"
                label={t("factory-loading.displayName")}
                onValueChange={setNewDocName}
                inputProps={{ placeholder: t("factory-loading.eGPackingList"), className: "h-8 text-sm" }}
                testId="input-doc-name"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleUpload}
                  isLoading={uploadMutation.isPending && t("factory-loading.uploadDocument")}
                  data-testid="button-confirm-upload"
                >
                  <Check className="h-3.5 w-3.5 me-1" />
                  {t("factory-loading.uploadDocument")}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPendingFile(null)}>
                  <X className="h-3.5 w-3.5 me-1" /> {t("factory-loading.cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              data-testid="button-upload-doc"
            >
              <Upload className="h-3.5 w-3.5 me-1" /> {t("factory-loading.chooseFile")}
            </Button>
          )}
        </div>
      )}
    </FormDialog>
  );
}

function NoDocumentsUploadedYetSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <EmptyState
      icon={XCircle}
      iconClassName="text-destructive-soft-foreground"
      title={t("factory-loading.noDocumentsUploadedYet")}
      className="py-8"
    />
  );
}
