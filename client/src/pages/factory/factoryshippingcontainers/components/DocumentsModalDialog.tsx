// Extracted from ./DocumentsModal.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { XCircle, Upload, Eye, Download, Trash2, Check, X, Paperclip, Loader2 } from "lucide-react";
import type { ShippingDocument } from "../types";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { UseMutationResult } from "@tanstack/react-query";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

const FILE_INPUT = {
  get "aria-label"() {
    return factoryLoadingText("factory-loading.chooseFile");
  },
  "data-testid": "input-file-upload",
} as const;
const removeDocButton = (id: number) => ({
  "aria-label": factoryLoadingText("factory-loading.remove2"),
  "data-testid": `button-remove-doc-${id}`,
});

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
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Paperclip className="h-4 w-4" />
            {tNode("factory-loading.documents", {
              invoiceNumber: (
                <span className="font-mono text-sm text-muted-foreground font-normal">{invoiceNumber}</span>
              ),
            })}
          </DialogTitle>
        </DialogHeader>

        <div className="min-w-0 space-y-4">
          {isLoading ? (
            <LoadingState title={t("factory-loading.loadingDocuments")} className="py-8" />
          ) : isError && docs.length === 0 ? (
            <ErrorState onAction={() => void refetch()} actionLabel={t("factory-loading.tryAgain")} className="py-8" />
          ) : docs.length === 0 ? (
            <NoDocumentsUploadedYetSection />
          ) : (
            <div className="border rounded-md overflow-hidden">
              <Table mobileLayout="cards">
                <NameTableHeader />
                <TableBody>
                  {docs.map((doc) =>
                    doc.isGhost ? (
                      <TableRow key={doc.id} data-testid={`row-doc-${doc.id}`} className="bg-destructive/5">
                        <TableCell colSpan={4} className="py-2">
                          <p className="text-xs font-medium text-destructive">{t("factory-loading.brokenRecord")}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t("factory-loading.noFileIsAttached")}
                          </p>
                        </TableCell>
                        <TableCell className="py-2">
                          {recordChanges.allowed && (
                            <Button
                              size="icon"
                              variant="ghost"
                              disabled={deleteMutation.isPending}
                              onClick={voidAsync(async () => {
                                if (await confirmDestructive(t("factory-loading.delete")))
                                  deleteMutation.mutate(doc.id);
                              })}
                              {...removeDocButton(doc.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ) : (
                      <TableRow key={doc.id} data-testid={`row-doc-${doc.id}`}>
                        <TableCell
                          className="text-sm font-medium max-w-[130px] truncate"
                          title={doc.displayName || doc.originalName}
                        >
                          {doc.displayName || doc.originalName || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {(doc.fileType || "FILE").split("/").pop()?.toUpperCase() || "FILE"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {fmtSize(doc.fileSize)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{doc.uploadedBy || "—"}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={voidAsync(() => handleViewDoc(doc))}
                              aria-label={t("factory-loading.viewDocument")}
                              title={t("factory-loading.viewDocument")}
                              data-testid={`button-view-doc-${doc.id}`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => void handleDownloadDoc(doc)}
                              aria-label={t("factory-loading.downloadDocument")}
                              title={t("factory-loading.downloadDocument")}
                              data-testid={`button-download-doc-${doc.id}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            {recordChanges.allowed && (
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={deleteMutation.isPending}
                                onClick={voidAsync(async () => {
                                  if (await confirmDestructive(t("factory-loading.delete")))
                                    deleteMutation.mutate(doc.id);
                                })}
                                {...removeDocButton(doc.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive-soft-foreground" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  )}
                </TableBody>
              </Table>
            </div>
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
                  <div className="space-y-1">
                    <Label className="text-xs">{t("factory-loading.displayName")}</Label>
                    <Input
                      value={newDocName}
                      onChange={(e) => setNewDocName(e.target.value)}
                      placeholder={t("factory-loading.eGPackingList")}
                      className="h-8 text-sm"
                      data-testid="input-doc-name"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleUpload}
                      disabled={uploadMutation.isPending}
                      data-testid="button-confirm-upload"
                    >
                      {uploadMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 me-1 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5 me-1" />
                      )}
                      {t("factory-loading.uploadDocument")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPendingFile(null)}>
                      <X className="h-3.5 w-3.5 me-1" /> {t("factory-loading.cancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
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
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("factory-loading.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NoDocumentsUploadedYetSection() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <EmptyState
      icon={XCircle}
      iconClassName="text-red-400"
      title={t("factory-loading.noDocumentsUploadedYet")}
      className="py-8"
    />
  );
}

function NameTableHeader() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="text-xs">{t("factory-loading.name")}</TableHead>
        <TableHead className="text-xs">{t("factory-loading.type")}</TableHead>
        <TableHead className="text-xs">{t("factory-loading.size")}</TableHead>
        <TableHead className="text-xs">{t("factory-loading.uploadedBy")}</TableHead>
        <TableHead className="w-32 text-xs">{t("factory-loading.actions")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
